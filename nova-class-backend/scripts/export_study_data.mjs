// Builds the backend copy of the TOPIK Hub study lists (Grammar & Meaning) from the frontend source, so the API can
// search and page them: data/topik/study/grammar.json (30), vocab.json (396), idioms.json (360).
//   node scripts/export_study_data.mjs            write the files
//   node scripts/export_study_data.mjs --check    exit 1 when the files are out of date (nothing is written)
// The frontend modules (coreGrammar.js, vocabData.js, idiomData.js and their i18n JSON) stay the single source of truth:
// edit them, then run this script. test/studyData.test.js fails when the two drift apart.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_FRONTEND_DIR = path.resolve(here, "../../nova-class-frontend/src/pages/victoria");
export const OUT_DIR = path.resolve(here, "../data/topik/study");
export const FILES = ["grammar", "vocab", "idioms"];

const readJson = (dir, name) => JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));
const load = (dir, name) => import(pathToFileURL(path.join(dir, name)).href);

/** The three study lists in the API's shape, read from the frontend data in `frontendDir`. */
export async function buildStudyData(frontendDir = DEFAULT_FRONTEND_DIR) {
  const { CORE_GRAMMAR, shortMeaning } = await load(frontendDir, "coreGrammar.js");
  const { VOCAB } = await load(frontendDir, "vocabData.js");
  const { IDIOM_DATA } = await load(frontendDir, "idiomData.js");
  const grammarVi = readJson(frontendDir, "grammarI18n.json").vi?.units || {};
  const vocabExtra = readJson(frontendDir, "vocabExtra.json");
  const vocabI18n = readJson(frontendDir, "vocabI18n.json");
  const idiomI18n = readJson(frontendDir, "idiomI18n.json");

  const grammar = CORE_GRAMMAR.map(item => {
    const vi = grammarVi[`core:${item.no}`] || {};
    const short = { en: shortMeaning(item, "en"), my: shortMeaning(item, "my"), ko: shortMeaning(item, "ko"), vi: vi.short || null };
    return {
      no: item.no,
      pattern: item.pattern,
      category: item.category,
      level: item.level,
      rule: item.rule,
      meaning: { my: item.my, en: short.en, ko: short.ko, vi: short.vi },
      short,
      examples: item.examples.map((ex, i) => ({
        ...(ex.label ? { label: ex.label } : {}),
        ko: ex.ko,
        focus: ex.focus || null,
        en: ex.en,
        my: ex.my || null,
        vi: vi.examples?.[i] || null,
      })),
    };
  });

  const vocab = Object.keys(VOCAB).map(Number).sort((a, b) => a - b).flatMap(level => VOCAB[level].map(w => {
    const key = `${level}:${w.no}`;
    const extra = vocabExtra[key] || {};
    const t = vocabI18n[key] || {};
    return {
      level,
      no: w.no,
      word: w.ko,
      meaning: { my: w.my, en: t.en || null, ko: t.ko || null, vi: t.vi || null },
      syn: extra.syn || [],
      ant: extra.ant || [],
      example: extra.example
        ? { ko: extra.example.ko, my: extra.example.my || null, en: t.ex?.en || null, vi: t.ex?.vi || null }
        : null,
    };
  }));

  const idioms = Object.entries(IDIOM_DATA).flatMap(([cat, list]) => list.map(e => {
    const t = idiomI18n[`${cat}:${e.n}`] || {};
    return { cat, n: e.n, expr: e.kr, meaning: { ko: e.ko, my: e.my, en: t.en || null, vi: t.vi || null } };
  }));

  return { grammar, vocab, idioms };
}

export const serialize = list => JSON.stringify(list, null, 2) + "\n";

async function main() {
  const check = process.argv.includes("--check");
  const data = await buildStudyData();
  const stale = [];
  for (const name of FILES) {
    const file = path.join(OUT_DIR, `${name}.json`);
    const text = serialize(data[name]);
    const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
    if (current === text) continue;
    if (check) { stale.push(name); continue; }
    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.writeFileSync(file, text);
    console.log(`wrote ${path.relative(process.cwd(), file)} (${data[name].length})`);
  }
  if (check && stale.length) {
    console.error(`out of date: ${stale.join(", ")} — run: node scripts/export_study_data.mjs`);
    process.exit(1);
  }
  if (!stale.length) console.log(check ? "study data is up to date" : "done");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(err => { console.error(err); process.exit(1); });
}
