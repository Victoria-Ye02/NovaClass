#!/usr/bin/env node
// REST API health and endpoint check for a running NovaClass backend. It never triggers an AI call: the signed-in
// checks only read data or send requests that the server must refuse before any model is asked.
//
//   npm run api:check                                    http://localhost:5001, unauthenticated checks only
//   API_BASE=http://localhost:5002 npm run api:check
//   NOVA_TOKEN=<jwt> npm run api:check                   + signed-in checks
//   NOVA_EMAIL=<id or email> NOVA_PASSWORD=<pw> npm run api:check     signs in first (one login attempt)
//
// Writes scripts/eval/reports/api-check-<time>.{json,md}; exits 1 when a check fails (skipped checks do not fail).
// The token and password are never printed or written to the report.
const path = require("path");
const { performance } = require("perf_hooks");
const { stats, mdTable, stamp, writeReport, REPORT_DIR } = require("./report");

const PROTECTED = [
  ["GET", "/api/auth/me", "Auth"],
  ["GET", "/api/progress/summary", "Progress"],
  ["GET", "/api/topik/study", "Grammar & Vocab"],
  ["GET", "/api/topik/study/vocab", "Grammar & Vocab"],
  ["GET", "/api/topik/writing/questions", "Writing Clinic"],
  ["POST", "/api/topik/writing/probe/coach", "Writing Clinic"],
  ["POST", "/api/kmate/drill/variants", "Smart Drill"],
  ["POST", "/api/kmate/drill/check", "Smart Drill"],
  ["POST", "/api/kmate/ask", "K-Mate"],
  ["GET", "/api/topik/exam/fresh", "TOPIK exam"],
];

const has = (cond, note) => (cond ? { ok: true } : { ok: false, note });

/** Every check: group, name, request, accepted statuses, whether it needs a token, and an optional body check. */
const CHECKS = [
  { id: "health", group: "Health", name: "API answers on /", method: "GET", path: "/", auth: "none", expect: [200],
    verify: b => has(typeof b?.status === "string", "no status field") },

  ...PROTECTED.map(([method, p, group]) => ({
    id: `guard:${method} ${p}`, group: `Auth guard · ${group}`, name: `${method} ${p} without a token is refused`,
    method, path: p, auth: "none", body: method === "POST" ? {} : undefined, expect: [401] })),

  { id: "guard:bad-token", group: "Auth guard", name: "a forged token is refused", method: "GET", path: "/api/topik/study",
    auth: "forged", expect: [401] },
  { id: "auth:wrong-password", group: "Auth", name: "a wrong password is refused (one attempt)", method: "POST", path: "/api/auth/login",
    auth: "none", body: { email: "api-check@example.invalid", password: "wrong-password-123" }, expect: [401, 429] },

  { id: "auth:me", group: "Auth", name: "the signed-in user can read their profile", method: "GET", path: "/api/auth/me",
    auth: "token", expect: [200], verify: b => has(b && (b.id || b.user || b.email || b.username), "no user in the reply") },
  { id: "progress:summary", group: "Progress", name: "dashboard progress summary", method: "GET", path: "/api/progress/summary",
    auth: "token", expect: [200] },

  { id: "study:summary", group: "Grammar & Vocab", name: "counts: 30 grammar, 396 words, 360 idioms", method: "GET", path: "/api/topik/study",
    auth: "token", expect: [200], verify: b => has(b?.grammar?.total === 30 && b?.vocab?.total === 396 && b?.idioms?.total === 360, "unexpected counts") },
  { id: "study:grammar-search", group: "Grammar & Vocab", name: "grammar search finds -는 바람에", method: "GET",
    path: `/api/topik/study/grammar?q=${encodeURIComponent("바람에")}`, auth: "token", expect: [200],
    verify: b => has(Array.isArray(b?.items) && b.items.some(g => g.pattern === "-는 바람에"), "-는 바람에 not found") },
  { id: "study:vocab-level", group: "Grammar & Vocab", name: "vocabulary level 6, first page", method: "GET",
    path: "/api/topik/study/vocab?level=6&pageSize=10", auth: "token", expect: [200],
    verify: b => has(b?.total === 97 && b.items?.length === 10 && b.items.every(w => w.level === 6), "level filter or paging is wrong") },
  { id: "study:bad-level", group: "Grammar & Vocab", name: "an impossible level is a 400", method: "GET",
    path: "/api/topik/study/vocab?level=9", auth: "token", expect: [400] },
  { id: "study:idiom", group: "Grammar & Vocab", name: "one proverb by id", method: "GET", path: "/api/topik/study/idioms/proverb-1",
    auth: "token", expect: [200], verify: b => has(typeof b?.expr === "string" && b.expr.length > 0, "no expression") },

  { id: "writing:questions", group: "Writing Clinic", name: "51–54 question list", method: "GET", path: "/api/topik/writing/questions",
    auth: "token", expect: [200], verify: b => has(Array.isArray(b?.items) && b.items.length > 0, "no questions") },
  { id: "writing:bad-stage", group: "Writing Clinic", name: "an unknown coaching stage is a 400 (before any AI call)", method: "POST",
    path: "/api/topik/writing/probe/coach", auth: "token", body: { stage: "not-a-stage" }, expect: [400] },

  { id: "drill:bad-domain", group: "Smart Drill", name: "an unknown section is a 400 (before any AI call)", method: "POST",
    path: "/api/kmate/drill/variants", auth: "token", body: { domain: "music", start: 1, end: 2 }, expect: [400] },
  { id: "drill:bad-review", group: "Smart Drill", name: "a review without wrong answers is a 400", method: "POST",
    path: "/api/kmate/drill/review", auth: "token", body: { wrongIds: [] }, expect: [400] },
  { id: "drill:bad-check", group: "Smart Drill", name: "checking an unknown question id is a 400", method: "POST",
    path: "/api/kmate/drill/check", auth: "token", body: { id: "not-an-id", answer: "A" }, expect: [400] },
];

const FORGED = "eyJhbGciOiJIUzI1NiJ9.eyJpZCI6MX0.not-a-real-signature";

/** Runs the checks against `base`. Without a token the signed-in checks are reported as skipped. */
async function runApiChecks({ base, token = null, fetchImpl = globalThis.fetch, timeoutMs = 10000, checks = CHECKS, now = () => performance.now() }) {
  const results = [];
  for (const c of checks) {
    const row = { id: c.id, group: c.group, name: c.name, method: c.method, path: c.path, expected: c.expect };
    if (c.auth === "token" && !token) { results.push({ ...row, result: "skipped", status: null, ms: null, note: "no token (set NOVA_TOKEN or NOVA_EMAIL/NOVA_PASSWORD)" }); continue; }
    const headers = { accept: "application/json" };
    if (c.body !== undefined) headers["content-type"] = "application/json";
    if (c.auth === "token") headers.authorization = `Bearer ${token}`;
    if (c.auth === "forged") headers.authorization = `Bearer ${FORGED}`;
    const t0 = now();
    try {
      const res = await fetchImpl(base.replace(/\/$/, "") + c.path, {
        method: c.method, headers, body: c.body === undefined ? undefined : JSON.stringify(c.body), signal: AbortSignal.timeout(timeoutMs),
      });
      const ms = Math.round(now() - t0);
      const body = await res.json().catch(() => null);
      let ok = c.expect.includes(res.status), note = ok ? "" : `expected ${c.expect.join(" or ")}, got ${res.status}`;
      if (ok && c.verify) { const v = c.verify(body); ok = v.ok; note = v.ok ? "" : v.note; }
      results.push({ ...row, result: ok ? "pass" : "fail", status: res.status, ms, note });
    } catch (err) {
      results.push({ ...row, result: "fail", status: null, ms: Math.round(now() - t0), note: err.name === "TimeoutError" ? `no answer in ${timeoutMs} ms` : err.message });
    }
  }
  const count = r => results.filter(x => x.result === r).length;
  return {
    meta: { tool: "NovaClass API check", base, signedIn: Boolean(token), at: new Date().toISOString(), node: process.version },
    totals: { pass: count("pass"), fail: count("fail"), skipped: count("skipped"), total: results.length },
    latencyMs: stats(results.map(r => r.ms)),
    results,
  };
}

/** Signs in once with NOVA_EMAIL / NOVA_PASSWORD and returns the token, or null with the reason. */
async function signIn({ base, email, password, fetchImpl = globalThis.fetch }) {
  const res = await fetchImpl(base.replace(/\/$/, "") + "/api/auth/login", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }),
  });
  const body = await res.json().catch(() => ({}));
  return res.ok && body.token ? { token: body.token } : { token: null, reason: `login answered ${res.status}` };
}

function renderMarkdown(report) {
  const { meta, totals, latencyMs, results } = report;
  return [
    `# NovaClass API Check — ${meta.at.slice(0, 19).replace("T", " ")} UTC`, "",
    `Server: \`${meta.base}\` · signed in: **${meta.signedIn ? "yes" : "no (signed-in checks skipped)"}** · Node ${meta.node}`, "",
    `**${totals.pass} passed · ${totals.fail} failed · ${totals.skipped} skipped** (of ${totals.total}) · latency avg ${latencyMs.avg ?? "—"} ms, p95 ${latencyMs.p95 ?? "—"} ms`, "",
    mdTable(["result", "group", "check", "request", "status", "ms", "note"], results.map(r => [
      r.result === "pass" ? "✅ pass" : r.result === "fail" ? "❌ fail" : "⏭ skipped", r.group, r.name, `${r.method} ${r.path}`, r.status, r.ms, r.note])),
    "", "No check calls an AI model: signed-in checks only read data or send requests the server must refuse first.", "",
  ].join("\n");
}

async function main() {
  const base = process.env.API_BASE || "http://localhost:5001";
  let token = process.env.NOVA_TOKEN || null;
  if (!token && process.env.NOVA_EMAIL && process.env.NOVA_PASSWORD) {
    const r = await signIn({ base, email: process.env.NOVA_EMAIL, password: process.env.NOVA_PASSWORD });
    token = r.token;
    if (!token) console.log(`sign-in failed (${r.reason}); running the unauthenticated checks only`);
  }
  const report = await runApiChecks({ base, token });
  const out = process.env.API_CHECK_OUT ? path.resolve(process.env.API_CHECK_OUT) : REPORT_DIR;
  const { jsonPath, mdPath } = writeReport({ dir: out, name: `api-check-${stamp()}`, json: report, markdown: renderMarkdown(report) });
  for (const r of report.results) console.log(`${r.result.padEnd(7)} ${String(r.status ?? "").padEnd(3)} ${r.method.padEnd(4)} ${r.path}${r.note ? `  — ${r.note}` : ""}`);
  const t = report.totals;
  console.log(`\n${t.pass} passed, ${t.fail} failed, ${t.skipped} skipped\nreport: ${path.relative(process.cwd(), jsonPath)}\n        ${path.relative(process.cwd(), mdPath)}`);
  process.exit(t.fail ? 1 : 0);
}

if (require.main === module) main().catch(err => { console.error(err.message); process.exit(1); });

module.exports = { CHECKS, PROTECTED, runApiChecks, signIn, renderMarkdown };
