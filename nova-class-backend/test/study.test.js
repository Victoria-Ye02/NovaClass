// TOPIK Hub study lists API: search and pages (services/topik/study.js), query checks (study.controller.js) and the
// routes behind sign-in (study.routes.js).
const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const jwt = require("jsonwebtoken");
const study = require("../services/topik/study");
const { readListQuery } = require("../controllers/victoria/study.controller");

// ── service ──────────────────────────────────────────────────
test("a list comes back one page at a time (30 by default) with the total and the number of pages", () => {
  const first = study.listStudy("vocab");
  assert.equal(first.total, 396);
  assert.equal(first.pageSize, 30);
  assert.equal(first.pages, 14);
  assert.equal(first.items.length, 30);
  assert.equal(first.items[0].id, "3-1");
  const last = study.listStudy("vocab", { page: 14 });
  assert.equal(last.items.length, 396 - 13 * 30);
});

test("a page past the end is kept on the last page, and pageSize is capped at 50", () => {
  const r = study.listStudy("grammar", { page: 99, pageSize: 7 });
  assert.equal(r.pages, 5);
  assert.equal(r.page, 5);
  assert.equal(r.items.length, 2);
  assert.equal(study.listStudy("idioms", { pageSize: 500 }).pageSize, 50);
});

test("search finds grammar by its Korean form, its English meaning and its Burmese meaning, ignoring case", () => {
  assert.deepEqual(study.listStudy("grammar", { q: "바람에" }).items.map(g => g.pattern), ["-는 바람에"]);
  assert.ok(study.listStudy("grammar", { q: "THANKS TO" }).items.some(g => g.pattern === "-(으)ㄴ/는 덕분에"));
  assert.ok(study.listStudy("grammar", { q: "ကျေးဇူး" }).items.some(g => g.no === 9));
});

test("search reaches example sentences, synonyms and idiom meanings", () => {
  assert.ok(study.listStudy("grammar", { q: "우산을 챙겼어요" }).items.some(g => g.no === 11));
  assert.ok(study.listStudy("vocab", { q: "등록하다" }).items.some(w => w.word === "가입하다"));
  assert.ok(study.listStudy("idioms", { q: "가는 날이 장날" }).items.some(e => e.cat === "proverb"));
});

test("vocabulary filters by level and idioms by category; filters and search combine", () => {
  const level5 = study.listStudy("vocab", { level: 5, pageSize: 50 });
  assert.equal(level5.total, 100);
  assert.ok(level5.items.every(w => w.level === 5));
  const news = study.listStudy("idioms", { cat: "news" });
  assert.equal(news.total, 52);
  assert.ok(news.items.every(e => e.cat === "news"));
  const both = study.listStudy("vocab", { level: 3, q: "join" });
  assert.ok(both.items.length >= 1 && both.items.every(w => w.level === 3));
});

test("a search with no match is an empty first page, not an error", () => {
  const r = study.listStudy("grammar", { q: "zzzz-no-such-text" });
  assert.deepEqual([r.total, r.page, r.pages, r.items.length], [0, 1, 1, 0]);
});

test("one item by id; unknown ids and lists give null", () => {
  assert.equal(study.findStudy("grammar", "7").pattern, "-는 바람에");
  assert.equal(study.findStudy("vocab", "3-1").word, "가입하다");
  assert.equal(study.findStudy("idioms", "proverb-1").expr, "가는 날이 장날");
  assert.equal(study.findStudy("grammar", "31"), null);
  assert.equal(study.findStudy("vocab", "7-1"), null);
  assert.equal(study.findStudy("recipes", "1"), null);
});

test("the summary counts each list, the vocabulary per level and the idioms per category", () => {
  assert.deepEqual(study.studySummary(), {
    grammar: { total: 30 },
    vocab: { total: 396, byLevel: { 3: 100, 4: 99, 5: 100, 6: 97 } },
    idioms: { total: 360, byCat: { idiom: 187, proverb: 121, news: 52 } },
  });
});

test("an unknown list name is refused by the service", () => {
  assert.throws(() => study.listStudy("recipes"), /Unknown study list/);
});

// ── query checks ─────────────────────────────────────────────
test("query: numbers are read from text, and missing values take the defaults", () => {
  assert.deepEqual(readListQuery("vocab", { q: "가", level: "4", page: "2", pageSize: "10" }).options,
    { q: "가", level: 4, cat: null, page: 2, pageSize: 10 });
  assert.deepEqual(readListQuery("grammar", {}).options, { q: "", level: null, cat: null, page: 1, pageSize: undefined });
});

test("query: bad values are refused with a reason", () => {
  const problem = (kind, q) => readListQuery(kind, q).problem;
  assert.match(problem("grammar", { sort: "name" }), /Unknown query parameter: sort/);
  assert.match(problem("grammar", { page: "0" }), /page must be/);
  assert.match(problem("grammar", { page: "1.5" }), /page must be/);
  assert.match(problem("grammar", { page: "abc" }), /page must be/);
  assert.match(problem("grammar", { pageSize: "51" }), /pageSize must be/);
  assert.match(problem("grammar", { level: "3" }), /level only applies to the vocab list/);
  assert.match(problem("vocab", { level: "7" }), /level must be one of/);
  assert.match(problem("vocab", { cat: "proverb" }), /cat only applies to the idioms list/);
  assert.match(problem("idioms", { cat: "song" }), /cat must be one of/);
  assert.match(problem("grammar", { q: "가".repeat(101) }), /q must be text up to 100/);
  assert.match(problem("grammar", { q: ["a", "b"] }), /q must be text/);
});

// ── routes ───────────────────────────────────────────────────
async function start(t) {
  process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";
  const app = express();
  app.use("/api/topik/study", require("../routes/victoria/study.routes"));
  const server = await new Promise(resolve => { const s = app.listen(0, () => resolve(s)); });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}/api/topik/study`;
  const token = jwt.sign({ id: 1, role: "student" }, process.env.JWT_SECRET);
  const get = (url, signedIn = true) => fetch(base + url, { headers: signedIn ? { authorization: `Bearer ${token}` } : {} });
  return { get };
}

test("routes: every study endpoint needs sign-in", async t => {
  const { get } = await start(t);
  for (const url of ["", "/grammar", "/vocab/3-1"]) assert.equal((await get(url, false)).status, 401, url || "/");
});

test("routes: the summary, a filtered page and one item", async t => {
  const { get } = await start(t);
  assert.equal((await (await get("")).json()).vocab.total, 396);
  const page = await (await get(`/vocab?level=6&q=${encodeURIComponent("가늠")}`)).json();
  assert.equal(page.kind, "vocab");
  assert.ok(page.items.some(w => w.word === "가늠하다"));
  const one = await (await get("/grammar/1")).json();
  assert.equal(one.examples[0].focus, "오면");
});

test("routes: unknown lists and items are 404, bad queries are 400, each with a code", async t => {
  const { get } = await start(t);
  const unknown = await get("/recipes");
  assert.equal(unknown.status, 404);
  assert.equal((await unknown.json()).code, "UNKNOWN_LIST");
  const missing = await get("/idioms/news-999");
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).code, "ITEM_NOT_FOUND");
  const bad = await get("/grammar?level=3");
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).code, "BAD_QUERY");
});
