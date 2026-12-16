// The study lists the API serves (data/topik/study/*.json): built from the frontend data, complete, and in step with it.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const DIR = path.join(__dirname, "../data/topik/study");
const read = name => JSON.parse(fs.readFileSync(path.join(DIR, `${name}.json`), "utf8"));
const FRONTEND = path.join(__dirname, "../../nova-class-frontend/src/pages/victoria");

test("the backend lists are exactly what the export script builds from the frontend data (run npm run study:export after editing it)", async t => {
  if (!fs.existsSync(FRONTEND)) return t.skip("frontend folder not present");
  const { buildStudyData, serialize, FILES } = await import("../scripts/export_study_data.mjs");
  const built = await buildStudyData(FRONTEND);
  for (const name of FILES) {
    assert.equal(fs.readFileSync(path.join(DIR, `${name}.json`), "utf8"), serialize(built[name]), `${name}.json is out of date`);
  }
});

test("30 core grammar, 396 words (levels 3–6) and 360 idioms, the same counts as TOPIK Hub", () => {
  assert.equal(read("grammar").length, 30);
  const vocab = read("vocab");
  assert.equal(vocab.length, 396);
  const perLevel = l => vocab.filter(w => w.level === l).length;
  assert.deepEqual([3, 4, 5, 6].map(perLevel), [100, 99, 100, 97]);
  const idioms = read("idioms");
  assert.equal(idioms.length, 360);
  assert.deepEqual(["idiom", "proverb", "news"].map(c => idioms.filter(e => e.cat === c).length), [187, 121, 52]);
});

test("every grammar example marks its grammar part, written as it appears in the sentence", () => {
  for (const g of read("grammar")) {
    assert.ok(g.examples.length >= 1, `grammar ${g.no} has no example`);
    for (const ex of g.examples) {
      assert.ok(ex.focus, `grammar ${g.no}: "${ex.ko}" has no focus`);
      assert.ok(ex.ko.includes(ex.focus), `grammar ${g.no}: focus "${ex.focus}" is not in "${ex.ko}"`);
    }
  }
});

test("every item has its Korean text and the Burmese and English meanings", () => {
  for (const g of read("grammar")) {
    assert.ok(g.pattern && g.rule, `grammar ${g.no}`);
    assert.ok(g.meaning.my && g.short.en && g.short.my && g.short.ko, `grammar ${g.no} meaning`);
    for (const ex of g.examples) assert.ok(ex.en && ex.my, `grammar ${g.no} example translation`);
  }
  for (const w of read("vocab")) {
    assert.ok(w.word && w.meaning.my && w.meaning.en, `word ${w.level}-${w.no}`);
    assert.ok(Array.isArray(w.syn) && Array.isArray(w.ant), `word ${w.level}-${w.no} syn/ant`);
  }
  for (const e of read("idioms")) assert.ok(e.expr && e.meaning.ko && e.meaning.my, `idiom ${e.cat}-${e.n}`);
});

test("numbers are unique inside each list, so an item id points to one item", () => {
  const unique = (list, key) => assert.equal(new Set(list.map(key)).size, list.length);
  unique(read("grammar"), g => g.no);
  unique(read("vocab"), w => `${w.level}-${w.no}`);
  unique(read("idioms"), e => `${e.cat}-${e.n}`);
});
