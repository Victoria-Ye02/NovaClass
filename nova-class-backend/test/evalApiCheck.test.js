// scripts/eval/api_check.js against an in-process server: auth guards, the study API and refusals that come before any AI.
const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const jwt = require("jsonwebtoken");
const { CHECKS, PROTECTED, runApiChecks, signIn, renderMarkdown } = require("../scripts/eval/api_check");

const auth = require("../middleware/auth.middleware");

// A stand-in API with the real auth middleware and the real study router; the other routes answer like the real ones do
// for these requests (a refusal before any AI call), so nothing here needs a database or a model.
async function startServer(t) {
  process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";
  const app = express();
  app.use(express.json());
  app.get("/", (req, res) => res.json({ status: "ok" }));
  app.use("/api/topik/study", require("../routes/victoria/study.routes"));
  app.get("/api/auth/me", auth, (req, res) => res.json({ id: req.user.id }));
  app.post("/api/auth/login", (req, res) => res.status(401).json({ error: "Wrong ID or password" }));
  app.get("/api/progress/summary", auth, (req, res) => res.json({ ok: true }));
  app.get("/api/topik/writing/questions", auth, (req, res) => res.json({ items: [{ id: "w102-51" }] }));
  app.post("/api/topik/writing/:id/coach", auth, (req, res) => res.status(400).json({ error: "stage must be one of: …" }));
  app.post("/api/kmate/drill/:step", auth, (req, res) => res.status(400).json({ error: "bad request" }));
  app.post("/api/kmate/ask", auth, (req, res) => res.json({}));
  app.get("/api/topik/exam/fresh", auth, (req, res) => res.json({}));
  const server = await new Promise(resolve => { const s = app.listen(0, () => resolve(s)); });
  t.after(() => server.close());
  return { base: `http://127.0.0.1:${server.address().port}`, token: jwt.sign({ id: 7 }, process.env.JWT_SECRET) };
}

test("the check list covers health, every guarded area, Grammar & Vocab, Writing Clinic and Smart Drill", () => {
  const groups = new Set(CHECKS.map(c => c.group.replace(/^Auth guard · /, "")));
  for (const g of ["Health", "Auth", "Grammar & Vocab", "Writing Clinic", "Smart Drill", "Progress"]) assert.ok(groups.has(g), g);
  assert.equal(CHECKS.filter(c => c.id.startsWith("guard:")).length, PROTECTED.length + 1);
  assert.equal(new Set(CHECKS.map(c => c.id)).size, CHECKS.length);
});

test("no check can start an AI call: every request to an AI route expects a refusal", () => {
  const aiRoutes = [/\/kmate\/drill\//, /\/writing\/.+\/coach$/, /\/kmate\/ask$/];
  for (const c of CHECKS.filter(c => aiRoutes.some(re => re.test(c.path)))) {
    assert.ok(c.expect.every(s => s >= 400), `${c.id} could reach the model`);
  }
});

test("signed in, every check passes against a server that behaves like NovaClass", async t => {
  const { base, token } = await startServer(t);
  const report = await runApiChecks({ base, token });
  const failed = report.results.filter(r => r.result !== "pass");
  assert.deepEqual(failed.map(r => `${r.id}: ${r.note}`), []);
  assert.equal(report.totals.pass, CHECKS.length);
  assert.equal(report.meta.signedIn, true);
});

test("without a token the signed-in checks are skipped, not failed", async t => {
  const { base } = await startServer(t);
  const report = await runApiChecks({ base });
  assert.equal(report.totals.fail, 0);
  assert.equal(report.totals.skipped, CHECKS.filter(c => c.auth === "token").length);
  assert.match(renderMarkdown(report), /signed-in checks skipped/);
});

test("a route that forgets its guard, or answers the wrong data, fails with a clear note", async t => {
  const app = express();
  app.get("/api/topik/study", (req, res) => res.json({ grammar: { total: 29 }, vocab: { total: 396 }, idioms: { total: 360 } }));
  const server = await new Promise(resolve => { const s = app.listen(0, () => resolve(s)); });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const pick = ids => CHECKS.filter(c => ids.includes(c.id));
  const report = await runApiChecks({ base, token: "x", checks: pick(["guard:GET /api/topik/study", "study:summary"]) });
  assert.deepEqual(report.results.map(r => [r.result, r.note]), [["fail", "expected 401, got 200"], ["fail", "unexpected counts"]]);
});

test("a server that does not answer is a failure with the reason", async () => {
  const report = await runApiChecks({ base: "http://127.0.0.1:9", checks: [CHECKS[0]], timeoutMs: 500 });
  assert.equal(report.results[0].result, "fail");
  assert.ok(report.results[0].note);
});

test("signIn returns the token, or the status when the login is refused (the password is never kept)", async () => {
  const ok = await signIn({ base: "http://x", email: "e", password: "p", fetchImpl: async () => ({ ok: true, json: async () => ({ token: "t" }) }) });
  assert.deepEqual(ok, { token: "t" });
  const no = await signIn({ base: "http://x", email: "e", password: "p", fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({}) }) });
  assert.deepEqual(no, { token: null, reason: "login answered 401" });
});
