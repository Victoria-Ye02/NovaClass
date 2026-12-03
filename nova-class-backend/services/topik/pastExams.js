// Real TOPIK II past questions (rounds 102 and 96, listening and reading), transcribed from the official papers and checked
// against the official answer keys (copied from the captain-teemo project, data/topik/past/<round>/<domain>.json).
// Smart Drill shows the model one or two of them as examples of how a number is asked, so a new question looks like the real
// one (instruction, text type, option style) without copying it. Questions whose passage is withheld for copyright, and
// picture questions whose options are only drawn in an image, are not usable as examples and are skipped.
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "../../data/topik/past");
const MAX_PASSAGE = 700;          // long passages are cut: the example only has to show the shape of the question

let cache = null;

function load() {
  if (cache) return cache;
  cache = [];
  let rounds = [];
  try { rounds = fs.readdirSync(ROOT).filter(name => /^\d+$/.test(name)); } catch { return cache; }
  for (const round of rounds.sort((a, b) => Number(b) - Number(a))) {
    for (const domain of ["reading", "listening"]) {
      try {
        const items = JSON.parse(fs.readFileSync(path.join(ROOT, round, `${domain}.json`), "utf8"));
        if (Array.isArray(items)) cache.push(...items);
      } catch { /* a missing or broken file only means fewer examples */ }
    }
  }
  return cache;
}

const usable = q => q && !q.withheld && !q.optionsInImage && Array.isArray(q.options) && q.options.length === 4
  && q.options.every(o => String(o).trim() && !/^[①②③④]$/.test(String(o).trim())) && /^[A-D]$/.test(String(q.answer || ""));

/** Up to `max` usable past questions for this exam number, newest round first. */
function examplesFor(domain, number, max = 2) {
  return load().filter(q => q.domain === domain && q.number === Number(number) && usable(q)).slice(0, max);
}

/** The examples as prompt text: instruction, passage, options and answer of each real question. */
function examplesText(domain, numbers, { perNumber = 2, maxTotal = 6 } = {}) {
  const blocks = [];
  for (const n of numbers) {
    for (const q of examplesFor(domain, n, perNumber)) {
      if (blocks.length >= maxTotal) break;
      const passage = String(q.passage || "").trim();
      blocks.push([
        `[${q.round}회 ${domain === "listening" ? "듣기" : "읽기"} ${q.number}번]`,
        `Instruction: ${q.instruction}`,
        q.question ? `Question: ${q.question}` : "",
        passage ? `Passage: ${passage.length > MAX_PASSAGE ? `${passage.slice(0, MAX_PASSAGE)}…` : passage}` : "",
        `Options: ${q.options.map((o, i) => `${"ABCD"[i]}) ${o}`).join(" / ")}`,
        `Answer: ${q.answer}`,
      ].filter(Boolean).join("\n"));
    }
  }
  return blocks.join("\n\n");
}

module.exports = { examplesFor, examplesText, _reset: () => { cache = null; } };
