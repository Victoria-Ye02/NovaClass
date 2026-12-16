// scripts/eval/benchmark.js, providers.js and report.js: the benchmark pipeline with fake providers (no network, no cost).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { runBenchmark, renderMarkdown, parseArgs, estimateCost } = require("../scripts/eval/benchmark");
const { fromEnv, resolveConfig, availability, normalizeUsage, makeProvider } = require("../scripts/eval/providers");
const { percentile, stats, mdTable, writeReport } = require("../scripts/eval/report");
const { cases } = require("../scripts/eval/cases.json");
const { configs } = require("../scripts/eval/configs.json");

// a clock that moves 100 ms per call for "fast" and 300 ms for "slow"
function fakeClock() {
  let t = 0;
  return { now: () => t, advance: ms => { t += ms; } };
}

test("report helpers: nearest-rank percentiles, stats and Markdown tables", () => {
  assert.equal(percentile([5, 1, 3, 2, 4], 50), 3);
  assert.equal(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95), 10);
  assert.equal(percentile([], 50), null);
  assert.deepEqual(stats([100, 200, 300]), { n: 3, min: 100, avg: 200, p50: 200, p95: 300, max: 300 });
  assert.deepEqual(stats([null, undefined]), { n: 0, min: null, avg: null, p50: null, p95: null, max: null });
  assert.equal(mdTable(["a", "b"], [["x|y", null]]), "| a | b |\n| --- | --- |\n| x\\|y | — |");
});

test("configs: env references resolve; cloud direct, OpenRouter (GPT, Gemini, Claude) and local are all listed", () => {
  assert.equal(fromEnv("env:LOCAL_LLM_MODEL|qwen2.5:7b", {}), "qwen2.5:7b");
  assert.equal(fromEnv("env:LOCAL_LLM_MODEL|qwen2.5:7b", { LOCAL_LLM_MODEL: "llama3.1:8b" }), "llama3.1:8b");
  assert.equal(fromEnv("gpt-4o", {}), "gpt-4o");
  assert.deepEqual(configs.map(c => c.id), ["cloud-fast", "cloud-strong", "cloud-claude", "cloud-groq", "cloud-gemini",
    "openrouter-gpt", "openrouter-gemini", "openrouter-claude", "local"]);
  assert.deepEqual([...new Set(configs.map(c => c.tier))].sort(), ["fast", "reasoning"]);
  const local = configs.find(c => c.id === "local");
  assert.equal(resolveConfig(local, {}).baseURL, "http://127.0.0.1:11434/v1");
});

test("OpenRouter configs: OpenAI-style endpoint, OPENROUTER_API_KEY only, provider/model names", () => {
  const or = configs.filter(c => c.id.startsWith("openrouter-"));
  assert.deepEqual(or.map(c => c.model), ["openai/gpt-4o-mini", "google/gemini-2.5-flash", "anthropic/claude-sonnet-4.5"]);
  for (const c of or) {
    assert.equal(c.provider, "openai-compatible");
    assert.equal(c.baseURL, "https://openrouter.ai/api/v1");
    assert.equal(c.keyEnv, "OPENROUTER_API_KEY");
    assert.deepEqual(c.requires, ["OPENROUTER_API_KEY"]);
  }
});

test("availability: a missing key or an absent local server means skipped, with the reason", async () => {
  assert.deepEqual(await availability({ requires: ["OPENAI_API_KEY"] }, { env: {} }), { ok: false, reason: "OPENAI_API_KEY not set" });
  assert.deepEqual(await availability({ requires: ["OPENAI_API_KEY"] }, { env: { OPENAI_API_KEY: "x" } }), { ok: true });
  const down = await availability({ provider: "local", requires: [], baseURL: "http://127.0.0.1:1/v1" },
    { env: {}, fetchImpl: async () => { throw new Error("ECONNREFUSED"); } });
  assert.equal(down.ok, false);
  assert.match(down.reason, /no local server/);
  const up = await availability({ provider: "local", requires: [], baseURL: "http://x/v1" }, { env: {}, fetchImpl: async () => ({ ok: true }) });
  assert.deepEqual(up, { ok: true });
});

test("usage from OpenAI and Anthropic replies is read the same way", () => {
  assert.deepEqual(normalizeUsage({ prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }), { prompt: 10, completion: 5, total: 15 });
  assert.deepEqual(normalizeUsage({ input_tokens: 7, output_tokens: 3 }), { prompt: 7, completion: 3, total: 10 });
  assert.deepEqual(normalizeUsage(undefined), { prompt: null, completion: null, total: null });
});

test("the mock provider answers with the case's mockReply and estimated tokens, without the network", async () => {
  const call = makeProvider({ tier: "fast" }, { mode: "mock", sleep: async () => {} });
  const r = await call({ system: "s", user: "uuuu", mockReply: "ANSWER: 2" });
  assert.equal(r.text, "ANSWER: 2");
  assert.equal(r.usage.estimated, true);
  assert.ok(r.usage.total > 0);
  assert.throws(() => makeProvider({}, { mode: "maybe" }), /Unknown mode/);
});

test("a run measures every case on every available config, skips the rest, and summarises pass rate, latency and tokens", async () => {
  const clock = fakeClock();
  const twoConfigs = [
    { id: "fast", label: "Fast", tier: "fast", model: "f", pricePer1M: { input: 1, output: 2 } },
    { id: "slow", label: "Slow", tier: "reasoning", model: "s", pricePer1M: { input: null, output: null } },
    { id: "gone", label: "Gone", tier: "fast", model: "g" },
  ];
  const providerFor = config => async ({ mockReply }) => {
    clock.advance(config.id === "fast" ? 100 : 300);
    return { text: config.id === "fast" ? mockReply : "I don't know", usage: { prompt: 10, completion: 5, total: 15 } };
  };
  const availabilityFor = async c => (c.id === "gone" ? { ok: false, reason: "GONE_KEY not set" } : { ok: true });
  const report = await runBenchmark({ cases, configs: twoConfigs, mode: "live", runs: 2, providerFor, availabilityFor, now: clock.now });

  assert.equal(report.results.length, 15 * 2 * 2);
  assert.deepEqual(report.configs.map(c => [c.id, c.status]), [["fast", "ran"], ["slow", "ran"], ["gone", "skipped"]]);
  const [fast, slow] = report.summary;
  assert.equal(fast.passed, 30);
  assert.equal(fast.passRate, 100);
  assert.deepEqual(fast.byDomain, { coding: { passed: 14, total: 14 }, topik: { passed: 16, total: 16 } });
  assert.equal(fast.latencyMs.p50, 100);
  assert.equal(slow.latencyMs.p50, 300);
  assert.equal(fast.tokens.total, 30 * 15);
  assert.equal(fast.tokens.avgPerCall, 15);
  assert.equal(fast.costUsd, Math.round(30 * (10 * 1 + 5 * 2) / 1e6 * 1e6) / 1e6);
  assert.equal(slow.costUsd, null);                                  // no price, no made-up cost
  assert.ok(slow.passed < slow.total);
});

test("a provider error is recorded as a failed call with its message, and the run goes on", async () => {
  let n = 0;
  const providerFor = () => async ({ mockReply }) => { if (n++ === 0) throw new Error("rate limited"); return { text: mockReply, usage: {} }; };
  const report = await runBenchmark({ cases: cases.slice(0, 3), configs: [{ id: "x", label: "X", tier: "fast", model: "m" }], mode: "live",
    providerFor, availabilityFor: async () => ({ ok: true }) });
  assert.equal(report.results[0].pass, false);
  assert.equal(report.results[0].error, "rate limited");
  assert.equal(report.results.slice(1).every(r => r.pass), true);
  assert.equal(report.summary[0].errors, 1);
});

test("the Markdown report has the configurations, the summary, every case and the failures; mock runs are labelled", async () => {
  const report = await runBenchmark({ cases, configs: [{ id: "cloud-fast", label: "Cloud fast", tier: "fast", model: "m" }], mode: "mock",
    providerFor: () => makeProvider({ tier: "fast" }, { mode: "mock", sleep: async () => {} }) });
  const md = renderMarkdown(report);
  assert.match(md, /MOCK RUN/);
  assert.match(md, /## Configurations/);
  assert.match(md, /## Summary/);
  for (const c of cases) assert.ok(md.includes(`| ${c.id} |`), `missing ${c.id}`);
  assert.match(md, /## Failures\n\nNone\./);
});

test("the report is written as a JSON + Markdown pair", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nova-bench-"));
  const { jsonPath, mdPath } = writeReport({ dir, name: "t", json: { a: 1 }, markdown: "# t" });
  assert.deepEqual(JSON.parse(fs.readFileSync(jsonPath, "utf8")), { a: 1 });
  assert.equal(fs.readFileSync(mdPath, "utf8"), "# t\n");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("command line: --mock / --live, config and case filters, runs capped at 10, unknown flags refused", () => {
  assert.equal(parseArgs(["--mock"]).mode, "mock");
  const a = parseArgs(["--live", "--configs", "cloud-fast, local", "--cases", "C1,T1", "--runs", "50"]);
  assert.deepEqual([a.mode, a.configs, a.cases, a.runs], ["live", ["cloud-fast", "local"], ["C1", "T1"], 10]);
  assert.throws(() => parseArgs(["--yolo"]), /Unknown option/);
  assert.equal(estimateCost({ pricePer1M: { input: 2, output: 4 } }, { prompt: 1e6, completion: 5e5 }), 4);
  assert.equal(estimateCost({ pricePer1M: { input: null, output: 4 } }, { prompt: 1, completion: 1 }), null);
});
