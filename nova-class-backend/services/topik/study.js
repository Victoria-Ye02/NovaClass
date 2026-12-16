// TOPIK Hub study lists (Grammar & Meaning) for the API: core grammar (30), vocabulary levels 3–6 (396) and
// idioms · proverbs · news metaphors (360). Read-only; the files are built from the frontend data by
// scripts/export_study_data.mjs. Search looks at the Korean text and every translation; one page goes back at a time.
const fs = require("fs");
const path = require("path");

const DIR = path.join(__dirname, "../../data/topik/study");
const KINDS = ["grammar", "vocab", "idioms"];
const LEVELS = [3, 4, 5, 6];
const CATS = ["idiom", "proverb", "news"];
const PAGE_SIZE = 30;
const MAX_PAGE_SIZE = 50;

let cache = null;
function lists() {
  if (!cache) cache = Object.fromEntries(KINDS.map(kind => [kind, JSON.parse(fs.readFileSync(path.join(DIR, `${kind}.json`), "utf8"))]));
  return cache;
}

const fold = text => String(text ?? "").normalize("NFC").toLowerCase();
const values = obj => Object.values(obj || {}).filter(Boolean);

// Everything a search looks at for one item, lower-cased.
function searchText(kind, item) {
  if (kind === "grammar") {
    return fold([item.pattern, ...item.category, item.rule, ...values(item.meaning), ...values(item.short),
      ...item.examples.flatMap(ex => [ex.ko, ex.en, ex.my, ex.vi])].filter(Boolean).join("\n"));
  }
  if (kind === "vocab") {
    return fold([item.word, ...values(item.meaning), ...item.syn, ...item.ant, ...values(item.example)].join("\n"));
  }
  return fold([item.expr, ...values(item.meaning)].join("\n"));
}

const idOf = (kind, item) => (kind === "grammar" ? String(item.no) : kind === "vocab" ? `${item.level}-${item.no}` : `${item.cat}-${item.n}`);

/**
 * One page of a study list.
 * @param {"grammar"|"vocab"|"idioms"} kind
 * @param {{ q?: string, level?: number, cat?: string, page?: number, pageSize?: number }} options
 *   level filters the vocabulary (3–6), cat filters the idioms (idiom | proverb | news).
 * @returns {{ kind, items, total, page, pages, pageSize }} the page number is kept inside 1..pages.
 */
function listStudy(kind, { q = "", level = null, cat = null, page = 1, pageSize = PAGE_SIZE } = {}) {
  if (!KINDS.includes(kind)) throw new Error(`Unknown study list: ${kind}`);
  const needle = fold(q).trim();
  const hits = lists()[kind].filter(item =>
    (level == null || item.level === level) &&
    (cat == null || item.cat === cat) &&
    (!needle || searchText(kind, item).includes(needle)));
  const size = Math.min(MAX_PAGE_SIZE, Math.max(1, pageSize));
  const pages = Math.max(1, Math.ceil(hits.length / size));
  const at = Math.min(pages, Math.max(1, page));
  const items = hits.slice((at - 1) * size, at * size).map(item => ({ id: idOf(kind, item), ...item }));
  return { kind, items, total: hits.length, page: at, pages, pageSize: size };
}

/** One item by its id ("7" for grammar, "3-25" for vocabulary, "proverb-12" for idioms), or null. */
function findStudy(kind, id) {
  if (!KINDS.includes(kind)) return null;
  const item = lists()[kind].find(x => idOf(kind, x) === String(id));
  return item ? { id: idOf(kind, item), ...item } : null;
}

/** How many items each list has, with the vocabulary per level and the idioms per category. */
function studySummary() {
  const { grammar, vocab, idioms } = lists();
  const count = (list, key, keys) => Object.fromEntries(keys.map(k => [k, list.filter(x => x[key] === k).length]));
  return {
    grammar: { total: grammar.length },
    vocab: { total: vocab.length, byLevel: count(vocab, "level", LEVELS) },
    idioms: { total: idioms.length, byCat: count(idioms, "cat", CATS) },
  };
}

module.exports = { KINDS, LEVELS, CATS, PAGE_SIZE, MAX_PAGE_SIZE, listStudy, findStudy, studySummary };
