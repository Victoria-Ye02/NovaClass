#!/usr/bin/env node
// Professor evaluation benchmark: 15 coding + TOPIK cases (cases.json) run against several model configurations
// (configs.json: cloud fast / cloud stronger / Claude / local). For every call it records latency (ms), token usage and
// a deterministic pass/fail (score.js), then writes a JSON + Markdown report to scripts/eval/reports/.
//
//   npm run bench -- --mock                       no network, no cost: checks the pipeline and the report
//   npm run bench -- --live                       real calls for every available config (costs money)
//   npm run bench -- --live --configs cloud-fast,local --cases C1,T1 --runs 3
//
// A config without its key (or without a running local server) is listed as skipped, not failed.
// Nothing here is mounted in the app; it only reads the app's AI services when --live is given.
const path = require("path");
const { performance } = require("perf_hooks");
const { scoreReply } = require("./score");
const { stats, mdTable, stamp, writeReport, REPORT_DIR } = require("./report");
const { resolveConfig, availability, makeProvider } = require("./providers");

const CASES_FILE = path.join(__dirname, "cases.json");
const CONFIGS_FILE = path.join(__dirname, "configs.json");

function estimateCost(config, usage) {
  const price = config.pricePer1M || {};
  if (!Number.isFinite(price.input) || !Number.isFinite(price.output)) return null;
  if (!Number.isFinite(usage.prompt) || !Number.isFinite(usage.completion)) return null;
  return (usage.prompt * price.input + usage.completion * price.output) / 1e6;
}

const sum = values => values.filter(Number.isFinite).reduce((a, b) => a + b, 0);

/**
 * Runs every case against every available config, one call at a time (so latencies do not disturb each other).
 * @param {object} o
 * @param {Array} o.cases                cases from cases.json
 * @param {Array} o.configs              resolved configs
 * @param {"mock"|"live"} o.mode
 * @param {number} [o.runs=1]            repeats per case (latency is noisy; 3+ is better for comparisons)
 * @param {number} [o.maxTokens=400]
 * @param {Function} [o.providerFor]     config → call function (default makeProvider)
 * @param {Function} [o.availabilityFor] config → { ok, reason } (default availability; mock mode skips it)
 * @param {Function} [o.now]             high-resolution clock in ms
 * @param {Function} [o.onProgress]      (line) => void
 */
async function runBenchmark({ cases, configs, mode, runs = 1, maxTokens = 400, providerFor, availabilityFor, now = () => performance.now(), onProgress = () => {} }) {
  const startedAt = new Date().toISOString();
  const providerOf = providerFor || (config => makeProvider(config, { mode }));
  const canRun = availabilityFor || (mode === "mock" ? async () => ({ ok: true }) : config => availability(config));

  const configRows = [];
  const results = [];
  for (const config of configs) {
    const avail = await canRun(config);
    configRows.push({ id: config.id, label: config.label, provider: config.provider, model: config.model, tier: config.tier,
      status: avail.ok ? "ran" : "skipped", reason: avail.ok ? null : avail.reason });
    if (!avail.ok) { onProgress(`skip ${config.id}: ${avail.reason}`); continue; }
    const call = providerOf(config);
    for (const c of cases) {
      for (let run = 1; run <= runs; run++) {
        const t0 = now();
        let text = "", usage = { prompt: null, completion: null, total: null }, error = null;
        try {
          ({ text, usage } = await call({ system: c.system, user: c.user, maxTokens, mockReply: c.mockReply }));
        } catch (err) {
          error = err.message || String(err);
        }
        const latencyMs = Math.round(now() - t0);
        const score = error ? { pass: false, checks: [{ type: "call", pass: false, detail: error }] } : scoreReply(c.checks, text);
        results.push({
          config: config.id, case: c.id, domain: c.domain, title: c.title, run, latencyMs,
          tokens: { prompt: usage.prompt, completion: usage.completion, total: usage.total, estimated: Boolean(usage.estimated) },
          costUsd: estimateCost(config, usage), pass: score.pass, checks: score.checks, error,
          reply: text.length > 600 ? `${text.slice(0, 600)}…` : text,
        });
        onProgress(`${config.id} ${c.id}#${run} ${score.pass ? "pass" : "FAIL"} ${latencyMs}ms`);
      }
    }
  }

  const summary = configRows.filter(c => c.status === "ran").map(c => {
    const rows = results.filter(r => r.config === c.id);
    const passed = rows.filter(r => r.pass).length;
    const byDomain = Object.fromEntries(["coding", "topik"].map(d => {
      const dr = rows.filter(r => r.domain === d);
      return [d, { passed: dr.filter(r => r.pass).length, total: dr.length }];
    }));
    const costs = rows.map(r => r.costUsd);
    return {
      config: c.id, label: c.label, tier: c.tier, model: c.model,
      passed, total: rows.length, passRate: rows.length ? Math.round((passed / rows.length) * 1000) / 10 : null,
      byDomain,
      latencyMs: stats(rows.map(r => r.latencyMs)),
      tokens: {
        prompt: sum(rows.map(r => r.tokens.prompt)), completion: sum(rows.map(r => r.tokens.completion)), total: sum(rows.map(r => r.tokens.total)),
        avgPerCall: rows.length ? Math.round(sum(rows.map(r => r.tokens.total)) / rows.length) : null,
        estimated: rows.some(r => r.tokens.estimated),
      },
      costUsd: costs.every(Number.isFinite) && costs.length ? Math.round(sum(costs) * 1e6) / 1e6 : null,
      errors: rows.filter(r => r.error).length,
    };
  });

  return {
    meta: { tool: "NovaClass professor evaluation benchmark", mode, runs, maxTokens, cases: cases.length,
      startedAt, finishedAt: new Date().toISOString(), node: process.version },
    configs: configRows,
    summary,
    results,
  };
}

/** The Markdown version of a benchmark report. */
function renderMarkdown(report) {
  const { meta, configs, summary, results } = report;
  const lines = [`# NovaClass Evaluation Benchmark — ${meta.startedAt.slice(0, 19).replace("T", " ")} UTC`, ""];
  if (meta.mode === "mock") lines.push("> **MOCK RUN** — replies are canned (`mockReply`) and tokens are estimated. This checks the pipeline only; do not compare models with it.", "");
  lines.push(`Mode: **${meta.mode}** · cases: **${meta.cases}** (7 coding, 8 TOPIK) · runs per case: **${meta.runs}** · max tokens: ${meta.maxTokens} · Node ${meta.node}`, "");

  lines.push("## Configurations", "", mdTable(["id", "label", "model", "tier", "status"],
    configs.map(c => [c.id, c.label, c.model, c.tier, c.status === "ran" ? "ran" : `skipped — ${c.reason}`])), "");

  lines.push("## Summary", "");
  if (!summary.length) lines.push("No configuration could run.", "");
  else lines.push(mdTable(
    ["config", "tier", "pass", "pass rate", "coding", "TOPIK", "avg ms", "p50 ms", "p95 ms", "tokens (total)", "tokens / call", "est. cost (USD)", "errors"],
    summary.map(s => [s.config, s.tier, `${s.passed}/${s.total}`, s.passRate === null ? null : `${s.passRate}%`,
      `${s.byDomain.coding.passed}/${s.byDomain.coding.total}`, `${s.byDomain.topik.passed}/${s.byDomain.topik.total}`,
      s.latencyMs.avg, s.latencyMs.p50, s.latencyMs.p95, `${s.tokens.total}${s.tokens.estimated ? " (est.)" : ""}`, s.tokens.avgPerCall,
      s.costUsd, s.errors])), "");

  const ran = summary.map(s => s.config);
  if (ran.length) {
    const caseIds = [...new Set(results.map(r => r.case))];
    lines.push("## Per case", "", "Each cell: result · median latency (ms) · tokens per call.", "");
    lines.push(mdTable(["case", "title", ...ran], caseIds.map(id => {
      const title = results.find(r => r.case === id).title;
      return [id, title, ...ran.map(cfg => {
        const rows = results.filter(r => r.case === id && r.config === cfg);
        if (!rows.length) return null;
        const passed = rows.filter(r => r.pass).length;
        const mark = passed === rows.length ? "✅" : passed === 0 ? "❌" : `⚠️ ${passed}/${rows.length}`;
        return `${mark} · ${stats(rows.map(r => r.latencyMs)).p50} · ${Math.round(sum(rows.map(r => r.tokens.total)) / rows.length)}`;
      })];
    })), "");

    const failed = results.filter(r => !r.pass);
    lines.push("## Failures", "");
    if (!failed.length) lines.push("None.", "");
    for (const f of failed) {
      lines.push(`- **${f.config} · ${f.case}#${f.run}** (${f.title}): ${f.checks.filter(c => !c.pass).map(c => `${c.type} — ${c.detail}`).join("; ")}`);
    }
    lines.push("");
  }
  lines.push("## How to read this", "",
    "- **pass**: every deterministic check in `scripts/eval/cases.json` passed (multiple-choice answer, required words, no pasted solution, language/script, length).",
    "- **latency** is wall-clock time for one request from this machine, so network distance counts; compare configs from the same run.",
    "- **tokens** come from the provider's usage report; `(est.)` means characters ÷ 4 (mock runs).",
    "- **cost** appears only when `pricePer1M` is filled in `scripts/eval/configs.json`.", "");
  return lines.join("\n");
}

function parseArgs(argv) {
  const args = { mode: null, configs: null, cases: null, runs: 1, out: REPORT_DIR };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], next = () => argv[++i];
    if (a === "--mock") args.mode = "mock";
    else if (a === "--live") args.mode = "live";
    else if (a === "--configs") args.configs = next().split(",").map(s => s.trim()).filter(Boolean);
    else if (a === "--cases") args.cases = next().split(",").map(s => s.trim()).filter(Boolean);
    else if (a === "--runs") args.runs = Math.max(1, Math.min(10, Number(next()) || 1));
    else if (a === "--out") args.out = path.resolve(next());
    else if (a === "--help" || a === "-h") args.help = true;
    else throw new Error(`Unknown option: ${a}`);
  }
  return args;
}

const USAGE = `Usage: node scripts/eval/benchmark.js (--mock | --live) [--configs id,id] [--cases C1,T1] [--runs N] [--out dir]
  --mock   no network, no cost (pipeline check)
  --live   real model calls for every available config (costs money)`;

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.mode) { console.log(USAGE); process.exit(args.help ? 0 : 2); }
  if (args.mode === "live") require("dotenv").config({ path: path.join(__dirname, "../../.env") });

  const caseFile = require(CASES_FILE);
  const allConfigs = require(CONFIGS_FILE).configs.map(c => resolveConfig(c));
  const configs = args.configs ? allConfigs.filter(c => args.configs.includes(c.id)) : allConfigs;
  const cases = args.cases ? caseFile.cases.filter(c => args.cases.includes(c.id)) : caseFile.cases;
  if (args.configs && configs.length !== args.configs.length) throw new Error(`Unknown config id. Known: ${allConfigs.map(c => c.id).join(", ")}`);
  if (args.cases && cases.length !== args.cases.length) throw new Error(`Unknown case id. Known: ${caseFile.cases.map(c => c.id).join(", ")}`);

  console.log(`${args.mode.toUpperCase()} run: ${cases.length} cases × ${configs.length} configs × ${args.runs} run(s)`);
  const report = await runBenchmark({ cases, configs, mode: args.mode, runs: args.runs, maxTokens: caseFile.maxTokens, onProgress: line => console.log("  " + line) });
  const { jsonPath, mdPath } = writeReport({ dir: args.out, name: `bench-${args.mode}-${stamp()}`, json: report, markdown: renderMarkdown(report) });
  for (const s of report.summary) console.log(`${s.config}: ${s.passed}/${s.total} passed, p50 ${s.latencyMs.p50} ms, ${s.tokens.total} tokens`);
  console.log(`report: ${path.relative(process.cwd(), jsonPath)}\n        ${path.relative(process.cwd(), mdPath)}`);
}

if (require.main === module) main().catch(err => { console.error(err.message); process.exit(1); });

module.exports = { runBenchmark, renderMarkdown, parseArgs, estimateCost };
