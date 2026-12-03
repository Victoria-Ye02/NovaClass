// Shared helpers for the evaluation scripts: latency statistics, Markdown tables and writing a JSON + Markdown report pair.
const fs = require("fs");
const path = require("path");

const REPORT_DIR = path.join(__dirname, "reports");

/** The p-th percentile (0–100) of numbers, by nearest rank; null for an empty list. */
function percentile(values, p) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))];
}

/** min / avg / p50 / p95 / max of a list of milliseconds, rounded; nulls when there is nothing to measure. */
function stats(values) {
  const v = values.filter(Number.isFinite);
  if (!v.length) return { n: 0, min: null, avg: null, p50: null, p95: null, max: null };
  const round = x => Math.round(x);
  return {
    n: v.length,
    min: round(Math.min(...v)),
    avg: round(v.reduce((a, b) => a + b, 0) / v.length),
    p50: round(percentile(v, 50)),
    p95: round(percentile(v, 95)),
    max: round(Math.max(...v)),
  };
}

const cell = v => (v === null || v === undefined || v === "" ? "—" : String(v).replace(/\|/g, "\\|").replace(/\n/g, " "));

/** A GitHub-flavoured Markdown table. */
function mdTable(headers, rows) {
  return [
    `| ${headers.map(cell).join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map(r => `| ${r.map(cell).join(" | ")} |`),
  ].join("\n");
}

/** A file-name-safe timestamp, e.g. 2026-12-02T01-46-05. */
const stamp = (date = new Date()) => date.toISOString().slice(0, 19).replace(/:/g, "-");

/** Writes <dir>/<name>.json and <dir>/<name>.md and returns both paths. */
function writeReport({ dir = REPORT_DIR, name, json, markdown }) {
  fs.mkdirSync(dir, { recursive: true });
  const jsonPath = path.join(dir, `${name}.json`);
  const mdPath = path.join(dir, `${name}.md`);
  fs.writeFileSync(jsonPath, JSON.stringify(json, null, 2) + "\n");
  fs.writeFileSync(mdPath, markdown.endsWith("\n") ? markdown : markdown + "\n");
  return { jsonPath, mdPath };
}

module.exports = { REPORT_DIR, percentile, stats, mdTable, stamp, writeReport };
