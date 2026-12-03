#!/usr/bin/env node
// Local-model evaluation (no cloud calls). Runs local_cases.json (15 coding hint cases + 10 short Q&A cases) against the
// `local` config in configs.json only (an OpenAI-compatible server such as Ollama). Cloud providers are never loaded here.
//
//   node scripts/eval/local_eval.js --mock                     pipeline check, no network
//   node scripts/eval/local_eval.js --live                     real calls to LOCAL_LLM_BASE_URL (default Ollama)
//   node scripts/eval/local_eval.js --live --runs 3 --max-tokens 450
//
// Timing: llmMs = one provider call (request sent → full reply). flowMs = the whole per-case step (prompt build, the call,
// scoring). Tokens come from the server's usage report; when it does not report usage they are estimated (chars ÷ 4).
const path = require("path");
const { performance } = require("perf_hooks");
const { scoreReply } = require("./score");
const { stats, mdTable, stamp, writeReport, REPORT_DIR } = require("./report");
const { resolveConfig, availability, makeProvider } = require("./providers");

const CASES_FILE = path.join(__dirname, "local_cases.json");
const CONFIGS_FILE = path.join(__dirname, "configs.json");
const LOCAL_ID = "local";
const MAX_TOKENS_RANGE = [400, 500];

const sum = values => values.filter(Number.isFinite).reduce((a, b) => a + b, 0);

/** Estimated USD from token counts and configs.json pricePer1M; null when the price is not filled in. */
function costOf(config, { prompt, completion }) {
  const p = config.pricePer1M || {};
  if (!Number.isFinite(p.input) || !Number.isFinite(p.output)) return null;
  if (!Number.isFinite(prompt) || !Number.isFinite(completion)) return null;
  return Math.round(((prompt * p.input + completion * p.output) / 1e6) * 1e6) / 1e6;
}

/**
 * The configs to run. Default: the local config only. A cloud config (provider other than "local") runs only when the
 * caller passes cloud: true, and only with live mode, so no cloud call can happen by accident.
 */
function selectConfigs(allConfigs, ids, { cloud = false, mode } = {}) {
  const wanted = ids && ids.length ? ids : [LOCAL_ID];
  return wanted.map(id => {
    const config = allConfigs.find(c => c.id === id);
    if (!config) throw new Error(`Unknown config "${id}". Known: ${allConfigs.map(c => c.id).join(", ")}`);
    if (config.provider !== "local") {
      if (!cloud) throw new Error(`Config "${id}" is a cloud config; add --cloud to run it`);
      if (mode !== "live") throw new Error(`Cloud config "${id}" needs --live`);
    }
    return config;
  });
}

/** Only the configuration whose provider is "local" may run here. */
function localConfigOrThrow(configs) {
  const config = configs.find(c => c.id === LOCAL_ID);
  if (!config) throw new Error(`No "${LOCAL_ID}" config in configs.json`);
  if (config.provider !== "local") throw new Error(`Refusing to run: config "${LOCAL_ID}" is provider "${config.provider}", not "local"`);
  return config;
}

/**
 * Runs every case `runs` times against one local config, one request at a time.
 * Returns { meta, summary, results } where every result has llmMs, flowMs, tokens, pass and checks.
 */
async function runLocalEval({ cases, config, mode, runs = 1, maxTokens = 450, providerFor, availabilityFor,
  now = () => performance.now(), onProgress = () => {}, delayMs = 0 }) {
  const startedAt = new Date().toISOString();
  const avail = availabilityFor ? await availabilityFor(config)
    : mode === "mock" ? { ok: true } : await availability(config);
  if (!avail.ok) return { meta: { mode, status: "not run", reason: avail.reason, startedAt, finishedAt: new Date().toISOString(), runs, maxTokens, cases: cases.length }, summary: null, results: [] };
  const call = providerFor ? providerFor(config) : makeProvider(config, { mode });

  const results = [];
  for (const c of cases) {
    for (let run = 1; run <= runs; run++) {
      // Free-tier pause between requests (not before the first one), so the run does not trip rate limits.
      if (delayMs > 0 && results.length > 0) await new Promise(r => setTimeout(r, delayMs));
      const flowStart = now();
      let text = "", usage = { prompt: null, completion: null, total: null }, error = null;
      const llmStart = now();
      try {
        ({ text, usage } = await call({ system: c.system, user: c.user, maxTokens, mockReply: c.mockReply }));
      } catch (err) {
        error = err.message || String(err);
      }
      const llmMs = Math.round(now() - llmStart);
      const score = error ? { pass: false, checks: [{ type: "call", pass: false, detail: error }] } : scoreReply(c.checks, text);
      const flowMs = Math.round(now() - flowStart);
      results.push({
        case: c.id, domain: c.domain, category: c.category, title: c.title, run,
        llmMs, flowMs,
        tokens: { prompt: usage.prompt, completion: usage.completion, total: usage.total, estimated: Boolean(usage.estimated) },
        pass: score.pass, checks: score.checks, error,
        reply: String(text ?? "").length > 500 ? `${String(text).slice(0, 500)}…` : String(text ?? ""),
      });
      onProgress(`${c.id}#${run} ${score.pass ? "pass" : "FAIL"} llm ${llmMs} ms, flow ${flowMs} ms`);
    }
  }

  const passed = results.filter(r => r.pass).length;
  const byDomain = Object.fromEntries(["coding", "qa"].map(d => {
    const rows = results.filter(r => r.domain === d);
    return [d, { passed: rows.filter(r => r.pass).length, total: rows.length }];
  }));
  const byCategory = {};
  for (const r of results) {
    byCategory[r.category] ??= { passed: 0, total: 0 };
    byCategory[r.category].total++;
    if (r.pass) byCategory[r.category].passed++;
  }
  const tokenTotal = sum(results.map(r => r.tokens.total));
  const summary = {
    requests: results.length,
    passed, failed: results.length - passed, passRate: results.length ? Math.round((passed / results.length) * 1000) / 10 : null,
    byDomain, byCategory,
    llmMs: stats(results.map(r => r.llmMs)),
    flowMs: stats(results.map(r => r.flowMs)),
    tokens: {
      prompt: sum(results.map(r => r.tokens.prompt)), completion: sum(results.map(r => r.tokens.completion)), total: tokenTotal,
      avgPerRequest: results.length ? Math.round(tokenTotal / results.length) : null,
      estimated: results.some(r => r.tokens.estimated),
      missing: results.filter(r => r.tokens.total === null).length,
    },
    errors: results.filter(r => r.error).length,
    costUsd: costOf(config, { prompt: sum(results.map(r => r.tokens.prompt)), completion: sum(results.map(r => r.tokens.completion)) }),
  };
  return {
    meta: { mode, status: "ran", configId: config.id, model: config.model, baseURL: config.baseURL, runs, maxTokens, cases: cases.length,
      startedAt, finishedAt: new Date().toISOString(), node: process.version },
    summary, results,
  };
}

/** Markdown report: the summary tables, then every failure with the checks that broke. */
function renderMarkdown(report) {
  const { meta, summary, results } = report;
  const lines = [`# Local model evaluation — ${meta.startedAt.slice(0, 19).replace("T", " ")} UTC`, ""];
  if (meta.mode === "mock") lines.push("> **MOCK RUN** — replies are canned (`mockReply`) and tokens are estimated. This checks the pipeline only; it says nothing about the model.", "");
  if (meta.status !== "ran") {
    lines.push(`**Not run:** ${meta.reason}`, "", "No requests were sent. Start the local server, then run again.", "");
    return lines.join("\n");
  }
  lines.push(`Config: **${meta.configId}** · model: **${meta.model}**${meta.baseURL ? ` at \`${meta.baseURL}\`` : ""} · mode: **${meta.mode}** · max tokens: ${meta.maxTokens} · runs per case: ${meta.runs} · Node ${meta.node}`, "");
  const s = summary;
  lines.push("## Summary", "", mdTable(["metric", "value"], [
    ["total requests", s.requests],
    ["passed / failed", `${s.passed} / ${s.failed}`],
    ["pass rate", s.passRate === null ? null : `${s.passRate}%`],
    ["coding passed", `${s.byDomain.coding.passed}/${s.byDomain.coding.total}`],
    ["Q&A passed", `${s.byDomain.qa.passed}/${s.byDomain.qa.total}`],
    ["tokens total (prompt + completion)", `${s.tokens.total}${s.tokens.estimated ? " (estimated)" : ""}`],
    ["tokens per request, average", s.tokens.avgPerRequest],
    ["LLM call ms: avg / p50 / p95 / max", `${s.llmMs.avg} / ${s.llmMs.p50} / ${s.llmMs.p95} / ${s.llmMs.max}`],
    ["full flow ms: avg / p50 / p95 / max", `${s.flowMs.avg} / ${s.flowMs.p50} / ${s.flowMs.p95} / ${s.flowMs.max}`],
    ["errors (call failed)", s.errors],
    ["estimated cost (USD)", s.costUsd === null ? "n/a (no price in configs.json)" : s.costUsd],
  ]), "");
  lines.push("## By category", "", mdTable(["category", "passed", "total"],
    Object.entries(s.byCategory).map(([k, v]) => [k, v.passed, v.total])), "");
  lines.push("## Per case", "", mdTable(["case", "category", "result", "llm ms", "flow ms", "tokens"],
    results.map(r => [r.case, r.category, r.pass ? "pass" : "FAIL", r.llmMs, r.flowMs, r.tokens.total])), "");
  const failed = results.filter(r => !r.pass);
  lines.push("## Failures and errors", "");
  if (!failed.length) lines.push("None.", "");
  for (const f of failed) {
    lines.push(`- **${f.case}#${f.run}** (${f.title}): ${f.checks.filter(c => !c.pass).map(c => `${c.type} — ${c.detail}`).join("; ")}`);
  }
  lines.push("", "## How to read this", "",
    "- **pass**: every deterministic check in `local_cases.json` passed (hint keywords present, fixed line absent, MCQ answer, script, length).",
    "- **llm ms** is one request from this machine to the local server; **flow ms** adds prompt building and scoring.",
    "- Accuracy checks are keyword and answer checks, not human grading. A pass does not prove the hint is good.", "");
  return lines.join("\n");
}

function parseArgs(argv) {
  const args = { mode: null, runs: 1, maxTokens: null, out: REPORT_DIR, help: false, configs: null, cloud: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], next = () => argv[++i];
    if (a === "--mock") args.mode = "mock";
    else if (a === "--live") args.mode = "live";
    else if (a === "--cloud") args.cloud = true;
    else if (a === "--configs") args.configs = next().split(",").map(s => s.trim()).filter(Boolean);
    else if (a === "--runs") args.runs = Math.max(1, Math.min(10, Number(next()) || 1));
    else if (a === "--max-tokens") args.maxTokens = Number(next());
    else if (a === "--delay-ms") args.delayMs = Math.max(0, Math.min(10000, Number(next()) || 0));
    else if (a === "--out") args.out = path.resolve(next());
    else if (a === "--help" || a === "-h") args.help = true;
    else throw new Error(`Unknown option: ${a}`);
  }
  if (args.maxTokens !== null && (!Number.isFinite(args.maxTokens) || args.maxTokens < MAX_TOKENS_RANGE[0] || args.maxTokens > MAX_TOKENS_RANGE[1])) {
    throw new Error(`--max-tokens must be between ${MAX_TOKENS_RANGE[0]} and ${MAX_TOKENS_RANGE[1]}`);
  }
  return args;
}

const USAGE = `Usage: node scripts/eval/local_eval.js (--mock | --live) [--runs N] [--max-tokens 400-500] [--out dir]
  --mock   no network (pipeline check)
  --live   calls the local server only (LOCAL_LLM_BASE_URL, LOCAL_LLM_MODEL); no cloud provider is used`;

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.mode) { console.log(USAGE); process.exit(args.help ? 0 : 2); }
  // Keys are read from the backend .env only in live mode; the values are never printed or written to a report.
  if (args.mode === "live") require("dotenv").config({ path: path.join(__dirname, "../../.env"), quiet: true });
  const caseFile = require(CASES_FILE);
  const configs = selectConfigs(require(CONFIGS_FILE).configs.map(c => resolveConfig(c)), args.configs, { cloud: args.cloud, mode: args.mode });
  const maxTokens = args.maxTokens ?? caseFile.maxTokens;
  let failed = false;
  for (const config of configs) {
    console.log(`${args.mode.toUpperCase()} run: ${config.id} (${config.model}), ${caseFile.cases.length} cases × ${args.runs} run(s), max tokens ${maxTokens}`);
    const report = await runLocalEval({ cases: caseFile.cases, config, mode: args.mode, runs: args.runs, maxTokens,
      delayMs: args.delayMs, onProgress: line => console.log("  " + line) });
    const { jsonPath, mdPath } = writeReport({ dir: args.out, name: `${config.id}-eval-${args.mode}-${stamp()}`, json: report, markdown: renderMarkdown(report) });
    if (report.meta.status !== "ran") {
      failed = true;
      console.log(`not run: ${report.meta.reason}`);
    } else {
      const s = report.summary;
      console.log(`${s.passed}/${s.requests} passed · tokens ${s.tokens.total} · LLM p95 ${s.llmMs.p95} ms · flow p95 ${s.flowMs.p95} ms · cost ${s.costUsd === null ? "n/a" : "$" + s.costUsd}`);
    }
    console.log(`report: ${path.relative(process.cwd(), jsonPath)}\n        ${path.relative(process.cwd(), mdPath)}`);
  }
  if (failed) process.exit(1);
}

if (require.main === module) main().catch(err => { console.error(err.message); process.exit(1); });

module.exports = { runLocalEval, renderMarkdown, parseArgs, localConfigOrThrow, selectConfigs, costOf };
