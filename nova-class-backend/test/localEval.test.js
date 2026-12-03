// scripts/eval/local_eval.js and local_cases.json: the local-only evaluation. No network calls: the provider is injected.
const test = require("node:test");
const assert = require("node:assert/strict");
const { runLocalEval, renderMarkdown, parseArgs, localConfigOrThrow } = require("../scripts/eval/local_eval");
const { scoreReply } = require("../scripts/eval/score");
const { cases, maxTokens } = require("../scripts/eval/local_cases.json");
const { configs } = require("../scripts/eval/configs.json");

const localConfig = configs.find(c => c.id === "local");

test("the set has 15 coding cases (5 categories × 3 variants) and 10 Q&A cases", () => {
  const coding = cases.filter(c => c.domain === "coding");
  const qa = cases.filter(c => c.domain === "qa");
  assert.equal(coding.length, 15);
  assert.equal(qa.length, 10);
  const perCategory = {};
  for (const c of coding) perCategory[c.category] = (perCategory[c.category] || 0) + 1;
  assert.equal(Object.keys(perCategory).length, 5);
  assert.deepEqual(Object.values(perCategory), [3, 3, 3, 3, 3]);
  assert.equal(new Set(cases.map(c => c.id)).size, cases.length, "case ids are unique");
});

test("every case has checks and a mock reply that passes them, so the pipeline check is meaningful", () => {
  for (const c of cases) {
    assert.ok(c.checks.length > 0, `${c.id} has checks`);
    assert.ok(scoreReply(c.checks, c.mockReply).pass, `${c.id} mock reply passes its checks`);
  }
});

test("every coding case checks that the fixed line is not pasted, and Q&A excerpts stay short", () => {
  for (const c of cases.filter(x => x.domain === "coding")) {
    const fixNot = c.checks.find(k => k.type === "not_contains");
    assert.ok(fixNot && fixNot.none.length > 0, `${c.id} checks that the fix is not pasted`);
  }
  for (const c of cases.filter(x => x.domain === "qa")) {
    const excerpt = c.user.split("\n\nQuestion:")[0];
    assert.ok(excerpt.length < 600, `${c.id} excerpt is short`);
  }
});

test("token limit must be within 400–500", () => {
  assert.ok(maxTokens >= 400 && maxTokens <= 500);
  assert.equal(parseArgs(["--mock", "--max-tokens", "420"]).maxTokens, 420);
  assert.throws(() => parseArgs(["--mock", "--max-tokens", "1000"]), /between 400 and 500/);
});

test("only the local config can run here; a cloud config is refused", () => {
  assert.equal(localConfigOrThrow(configs).provider, "local");
  const cloud = configs.filter(c => c.provider !== "local").map(c => ({ ...c, id: "local" }));
  assert.throws(() => localConfigOrThrow(cloud), /Refusing to run/);
});

test("a run with no local server records 'not run' and sends no request", async () => {
  let called = false;
  const report = await runLocalEval({
    cases, config: localConfig, mode: "live", maxTokens: 450,
    availabilityFor: async () => ({ ok: false, reason: "no local server at http://127.0.0.1:11434/v1" }),
    providerFor: () => { called = true; return async () => ({ text: "", usage: {} }); },
  });
  assert.equal(called, false);
  assert.equal(report.meta.status, "not run");
  assert.match(renderMarkdown(report), /Not run/);
});

test("a run records LLM and full-flow timing, token totals and pass counts per domain", async () => {
  let t = 0;
  const now = () => (t += 5); // each reading advances the clock 5 ms
  const report = await runLocalEval({
    cases, config: localConfig, mode: "live", runs: 1, maxTokens: 450, now,
    availabilityFor: async () => ({ ok: true }),
    providerFor: () => async ({ mockReply }) => ({ text: mockReply, usage: { prompt: 100, completion: 20, total: 120 } }),
  });
  const s = report.summary;
  assert.equal(s.requests, 25);
  assert.equal(s.passed, 25);
  assert.equal(s.tokens.total, 25 * 120);
  assert.equal(s.tokens.avgPerRequest, 120);
  assert.equal(s.byDomain.coding.total, 15);
  assert.equal(s.byDomain.qa.total, 10);
  assert.ok(Number.isFinite(s.llmMs.p95) && Number.isFinite(s.flowMs.p95));
  assert.match(renderMarkdown(report), /LLM call ms/);
});

test("a call that throws is counted as a failed request with its error, and the run continues", async () => {
  const report = await runLocalEval({
    cases: cases.slice(0, 2), config: localConfig, mode: "live", runs: 1, maxTokens: 450,
    availabilityFor: async () => ({ ok: true }),
    providerFor: () => async () => { throw new Error("connect ECONNREFUSED"); },
  });
  assert.equal(report.summary.requests, 2);
  assert.equal(report.summary.errors, 2);
  assert.equal(report.summary.passed, 0);
  assert.match(report.results[0].checks[0].detail, /ECONNREFUSED/);
});

test("cloud configs need --cloud and --live; local stays the default", () => {
  const { selectConfigs, costOf } = require("../scripts/eval/local_eval");
  assert.deepEqual(selectConfigs(configs, null).map(c => c.id), ["local"]);
  assert.throws(() => selectConfigs(configs, ["cloud-groq"], { cloud: false, mode: "live" }), /add --cloud/);
  assert.throws(() => selectConfigs(configs, ["cloud-groq"], { cloud: true, mode: "mock" }), /needs --live/);
  assert.deepEqual(selectConfigs(configs, ["cloud-groq", "cloud-gemini"], { cloud: true, mode: "live" }).map(c => c.id), ["cloud-groq", "cloud-gemini"]);
  assert.throws(() => selectConfigs(configs, ["no-such"], { cloud: true, mode: "live" }), /Unknown config/);
});

test("Groq and Gemini are OpenAI-compatible configs whose keys come from their own variables", () => {
  for (const id of ["cloud-groq", "cloud-gemini"]) {
    const c = configs.find(x => x.id === id);
    assert.equal(c.provider, "openai-compatible");
    assert.ok(c.baseURL.startsWith("https://"));
    assert.deepEqual(c.requires, [c.keyEnv]);
    assert.equal(c.pricePer1M.input, 0);
  }
});

test("cost is $0 on free tiers and null when a price is not filled in", () => {
  const { costOf } = require("../scripts/eval/local_eval");
  const groq = configs.find(c => c.id === "cloud-groq");
  assert.equal(costOf(groq, { prompt: 1000, completion: 1000 }), 0);
  assert.equal(costOf({ pricePer1M: { input: null, output: null } }, { prompt: 1, completion: 1 }), null);
  assert.equal(costOf({ pricePer1M: { input: 2, output: 10 } }, { prompt: 1000000, completion: 1000000 }), 12);
});
