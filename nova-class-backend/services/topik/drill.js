// Smart Drill in two steps, with the answers kept on the server:
//   ① AI 변형  - one new question for every number the student picked (question bank first, then the model);
//   ② 약점 반복 - for every question answered wrong, new questions of the same TOPIK question type (the server finds the type from
//                the question id, never from anything the browser says).
// Every question handed out is stored in topik_drill_items; lists leave out the answer, explanation, tip and weak point, which only
// come back from check(). A graded answer is also stored as a quiz attempt, so the Weakness Analyzer counts it.
const crypto = require("crypto");
const { rangeForQuestionNumber, questionBounds, domainByKey } = require("./questionRanges");
const quizStore = require("./quizStore");

const MAX_GENERATED_PER_REQUEST = 20;  // new questions one request may ask the model for; the rest is reported as shortage
const PER_WRONG = 2;                   // ② makes this many new questions for each wrong answer (perWrong, 1~3)
const PER_NUMBER = 1;                  // ① gives this many questions for each number (perNumber, 1~3)
const MAX_PER = 3;
const GENERATION_CONCURRENCY = 4;      // ① sends this many requests (of up to 4 numbers each) at once
const MAX_WRONG_IDS = 100;
const MAX_EXCLUDE_IDS = 400;
const LETTERS = ["A", "B", "C", "D"];
const ID_SHAPE = /^dq_[a-f0-9]{20}$/;

const TABLE = `CREATE TABLE IF NOT EXISTS topik_drill_items (
  id VARCHAR(32) NOT NULL PRIMARY KEY,
  user_id INT NOT NULL,
  stage ENUM('variants','review') NOT NULL,
  domain VARCHAR(16) NOT NULL,
  number INT NULL,
  type_key VARCHAR(40) NULL,
  difficulty VARCHAR(16) NULL,
  language VARCHAR(10) NOT NULL,
  body JSON NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_drill_user (user_id, created_at)
)`;

let ready = null;
function ensureTable(pool) {
  if (!ready) ready = pool.query(TABLE).catch(err => { ready = null; throw err; });
  return ready;
}

class DrillError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const newId = () => `dq_${crypto.randomBytes(10).toString("hex")}`;
const letterOf = value => String(value || "").trim().toUpperCase()[0] || "";
const parseBody = body => (typeof body === "string" ? JSON.parse(body) : body);

/** A question as the browser may see it: no answer, explanation, tip or weak point. */
function toItem(id, q, stage) {
  const range = rangeForQuestionNumber(q.domain, q.number);
  return {
    id,
    stage,
    domain: q.domain,
    number: Number.isInteger(q.number) ? q.number : null,
    typeKey: range?.key || null,
    typeLabel: range ? `${range.range}번 · ${range.ko}` : null,
    question: String(q.question || ""),
    passage: String(q.passage || ""),
    options: Array.isArray(q.options) ? q.options.map(String) : [],
  };
}

const complete = q => q && String(q.question || "").trim() && Array.isArray(q.options) && q.options.length === 4 && LETTERS.includes(letterOf(q.answer));

/** Runs `work` over the items, at most `limit` at a time, keeping their order. */
async function mapPool(items, limit, work) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => { while (next < items.length) { const i = next++; out[i] = await work(items[i], i); } };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** perNumber / perWrong from the request: 1~3, or the default. */
function perCount(value, fallback, name) {
  if (value === undefined || value === null || value === "") return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > MAX_PER) throw new DrillError(400, `${name} must be a whole number from 1 to ${MAX_PER}`);
  return n;
}

/** The question texts behind drill ids this student already saw (so they are not handed out again). */
async function seenQuestionTexts(pool, userId, excludeIds) {
  if (!Array.isArray(excludeIds) || excludeIds.length > MAX_EXCLUDE_IDS) throw new DrillError(400, `excludeIds may hold up to ${MAX_EXCLUDE_IDS} ids`);
  const ids = excludeIds.map(String).filter(id => ID_SHAPE.test(id));
  const seen = new Set();
  if (!ids.length) return seen;
  await ensureTable(pool);
  const [rows] = await pool.query(`SELECT body FROM topik_drill_items WHERE user_id = ? AND id IN (${ids.map(() => "?").join(",")})`, [userId, ...ids]);
  for (const r of rows) seen.add(String(parseBody(r.body)?.question || ""));
  return seen;
}

/** Runs of numbers cut into pieces of NUMBERS_PER_REQUEST, e.g. 1~10 -> [1..4], [5..8], [9,10]: each piece is one request. */
const NUMBERS_PER_REQUEST = 4;
const chunks = numbers => runs(numbers).flatMap(run => Array.from({ length: Math.ceil(run.length / NUMBERS_PER_REQUEST) }, (_, i) => run.slice(i * NUMBERS_PER_REQUEST, (i + 1) * NUMBERS_PER_REQUEST)));

/** Numbers in a row, e.g. [3,4,5,9] -> [[3,4,5],[9]]. */
const runs = numbers => numbers.reduce((out, n) => {
  const last = out[out.length - 1];
  if (last && last[last.length - 1] === n - 1) last.push(n); else out.push([n]);
  return out;
}, []);

async function storeItems(pool, { userId, stage, difficulty, language, questions }) {
  await ensureTable(pool);
  const items = [];
  for (const q of questions) {
    const id = newId();
    const range = rangeForQuestionNumber(q.domain, q.number);
    const body = { question: q.question, passage: q.passage || "", options: q.options, answer: letterOf(q.answer), explanation: q.explanation || "", tip: q.tip || "", weakness: q.weakness || "" };
    await pool.query(
      "INSERT INTO topik_drill_items (id, user_id, stage, domain, number, type_key, difficulty, language, body) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [id, userId, stage, q.domain, Number.isInteger(q.number) ? q.number : null, range?.key || null, difficulty || null, language, JSON.stringify(body)]
    );
    items.push(toItem(id, q, stage));
  }
  return items;
}

/** Keeps only the questions the model answers the same way when it solves them without seeing the answer. */
async function keepVerified(questions, verify) {
  if (!verify || !questions.length) return questions;
  let solved;
  try {
    solved = await verify(questions.map(q => ({ question: q.question, passage: q.passage || "", options: q.options })));
  } catch (err) {
    console.error("[Drill] answer check skipped:", err.message);   // without a model the bank questions are still served
    return questions;
  }
  // null: the check could not answer that one, so it is served as it is
  return questions.filter((q, i) => solved?.[i] == null || letterOf(solved[i]) === letterOf(q.answer));
}

function checkLevelAndLanguage({ difficulty, language }) {
  if (difficulty && !["easy", "medium", "hard"].includes(difficulty)) throw new DrillError(400, "difficulty must be easy, medium or hard");
  if (!["en", "ko", "my", "vi"].includes(language)) throw new DrillError(400, "language must be en, ko, my or vi");
}

/**
 * ① AI 변형: perNumber (default 1) questions for each number from start to end, none the student saw in this drill (excludeIds).
 * deps: { pool, makeQuestions(args) (the K-Mate question pipeline), countBanked(key) -> Map(number -> stored), verify(questions) }
 */
async function variants(deps, { userId, domain, start, end, difficulty = "", language = "en", perNumber, excludeIds = [] }) {
  if (!domainByKey(domain)) throw new DrillError(400, "domain must be reading, listening or writing");
  checkLevelAndLanguage({ difficulty, language });
  const per = perCount(perNumber, PER_NUMBER, "perNumber");
  const bounds = questionBounds(domain);
  const first = Number(start), last = Number(end);
  if (!Number.isInteger(first) || !Number.isInteger(last) || first < bounds.first || last > bounds.last || first > last) {
    throw new DrillError(400, `start and end must be numbers from ${bounds.first} to ${bounds.last}, start not after end`);
  }
  const seen = await seenQuestionTexts(deps.pool, userId, excludeIds);
  const numbers = Array.from({ length: last - first + 1 }, (_, i) => first + i);

  // Numbers the bank already holds cost nothing; of the others only MAX_GENERATED_PER_REQUEST questions are written now.
  let banked = new Map();
  try { banked = await deps.countBanked({ domain, difficulty, language }); } catch { /* an empty bank: every number is new */ }
  const toWrite = numbers.filter(n => !(banked.get(n) > 0));
  const skipped = new Set(toWrite.slice(Math.floor(MAX_GENERATED_PER_REQUEST / per)));
  const asked = numbers.filter(n => !skipped.has(n));

  // Each round asks once per number; the bank hands out its least-served question first, so a later round (or a retry for a
  // question already seen) gets a different one. Runs of numbers go GENERATION_CONCURRENCY at a time.
  const byNumber = new Map(asked.map(n => [n, []]));
  const texts = new Set(seen);
  const want = n => per - byNumber.get(n).length;
  // a number whose question came back already seen gets ONE more try; a number the model could not write, or whose answer
  // failed the check, does not (it is reported as shortage, so the generation limit and the answer check hold)
  let retry = new Set();
  for (let round = 0; round < per + 1; round++) {
    const open = round < per ? asked.filter(n => want(n) > 0) : asked.filter(n => retry.has(n) && want(n) > 0);
    if (!open.length) break;
    retry = new Set();
    const batches = await mapPool(chunks(open), GENERATION_CONCURRENCY, run =>
      deps.makeQuestions({ topic: "TOPIK II smart drill", count: run.length, language, difficulty, domain, startQuestion: run[0], endQuestion: run[run.length - 1], pastExamples: true })
        .catch(err => { console.error("[Drill] could not make questions:", err.message); return []; }));
    const made = batches.flat().map(q => ({ ...q, domain })).filter(complete);
    for (const q of made) if (texts.has(String(q.question)) && byNumber.has(q.number)) retry.add(q.number);
    const verified = await keepVerified(made.filter(q => !texts.has(String(q.question))), deps.verify);
    for (const q of verified) {
      if (!byNumber.has(q.number) || want(q.number) <= 0 || texts.has(String(q.question))) continue;
      byNumber.get(q.number).push(q);
      texts.add(String(q.question));
    }
  }
  const chosen = numbers.flatMap(n => byNumber.get(n) || []);
  const items = await storeItems(deps.pool, { userId, stage: "variants", difficulty, language, questions: chosen });
  // overLimit: numbers left out only because of the per-request limit (the screen runs them as the next set)
  return {
    items, total: items.length, generated: chosen.length, shortage: numbers.filter(n => !(byNumber.get(n)?.length)),
    limit: MAX_GENERATED_PER_REQUEST, overLimit: numbers.filter(n => skipped.has(n)),
  };
}

/** ② 약점 반복: PER_WRONG new questions of the same question type for every wrong answer the student had. */
async function review(deps, { userId, wrongIds, difficulty = "", language = "en", excludeIds = [], perWrong }) {
  const ids = [...new Set((Array.isArray(wrongIds) ? wrongIds : []).map(String))].filter(id => ID_SHAPE.test(id));
  if (!ids.length || ids.length > MAX_WRONG_IDS) throw new DrillError(400, `wrongIds must hold 1 to ${MAX_WRONG_IDS} drill question ids`);
  if (!Array.isArray(excludeIds) || excludeIds.length > MAX_EXCLUDE_IDS) throw new DrillError(400, `excludeIds may hold up to ${MAX_EXCLUDE_IDS} ids`);
  checkLevelAndLanguage({ difficulty, language });
  const perEach = perCount(perWrong, PER_WRONG, "perWrong");

  await ensureTable(deps.pool);
  const [rows] = await deps.pool.query(
    `SELECT id, domain, number, body FROM topik_drill_items WHERE user_id = ? AND id IN (${ids.map(() => "?").join(",")})`,
    [userId, ...ids]
  );
  // Group the wrong answers by the question type their number belongs to.
  const groups = new Map();
  for (const row of rows) {
    const range = rangeForQuestionNumber(row.domain, row.number);
    if (!range) continue;
    const key = `${row.domain}:${range.key}`;
    const body = parseBody(row.body);
    const group = groups.get(key) || { domain: row.domain, range, numbers: [], weaknesses: [] };
    group.numbers.push(row.number);
    if (body?.weakness) group.weaknesses.push(body.weakness);
    groups.set(key, group);
  }
  if (!groups.size) throw new DrillError(404, "None of these questions belong to your drill.");

  // Earlier questions of this drill are not handed out again.
  const seenQuestions = await seenQuestionTexts(deps.pool, userId, excludeIds);

  // The budget is shared out first (synchronously), then the question types are written at the same time: two groups are always
  // different types, so they never wait for each other.
  let budget = MAX_GENERATED_PER_REQUEST;
  const shortage = [];
  const overLimit = [];
  const plans = [...groups.values()].map(group => {
    const want = Math.min(group.numbers.length * perEach, budget);
    budget -= want;
    if (want < group.numbers.length * perEach) { shortage.push(...group.numbers); overLimit.push(...group.numbers); }
    return { group, want };
  }).filter(p => p.want > 0);
  const madeByGroup = await mapPool(plans, GENERATION_CONCURRENCY, async ({ group, want }) => {
    const [lo, hi] = group.range.range.split("~").map(Number);
    try {
      const questions = await deps.makeQuestions({
        topic: "TOPIK II smart drill review", count: want, language, difficulty, domain: group.domain,
        startQuestion: lo, endQuestion: Number.isInteger(hi) ? hi : lo,
        focus: [...new Set(group.weaknesses)].slice(0, 4), pastExamples: true,
      });
      // the model may not number them; each takes a number of the wrong answers it practises
      return questions.map((q, i) => ({ ...q, domain: group.domain, number: group.numbers[i % group.numbers.length] }));
    } catch (err) {
      console.error("[Drill] could not make review questions:", err.message);
      shortage.push(...group.numbers);
      return [];
    }
  });
  const made = madeByGroup.flat();
  const fresh = made.filter(complete).filter(q => !seenQuestions.has(String(q.question)));
  const verified = await keepVerified(fresh, deps.verify);
  const items = await storeItems(deps.pool, { userId, stage: "review", difficulty, language, questions: verified });
  const focus = [...groups.values()].map(g => ({ typeKey: g.range.key, label: `${g.range.range}번 · ${g.range.ko}` }));
  return { items, total: items.length, generated: items.length, shortage: [...new Set(shortage)], focus, limit: MAX_GENERATED_PER_REQUEST, overLimit: [...new Set(overLimit)] };
}

/** Grades one answer. Only here do the answer, explanation, tip and weak point leave the server. */
async function check(deps, { userId, id, answer }) {
  const choice = letterOf(answer);
  if (!ID_SHAPE.test(String(id || ""))) throw new DrillError(400, "Unknown question id");
  if (!LETTERS.includes(choice)) throw new DrillError(400, "answer must be A, B, C or D");
  await ensureTable(deps.pool);
  const [rows] = await deps.pool.query("SELECT id, stage, domain, number, difficulty, language, body FROM topik_drill_items WHERE id = ? AND user_id = ?", [id, userId]);
  const row = rows[0];
  if (!row) throw new DrillError(404, "This question is not part of your drill.");
  const body = parseBody(row.body);
  const correct = choice === body.answer;
  try {
    // a storage problem must not take the result away
    await quizStore.saveAttempt(deps.pool, {
      userId, topic: "TOPIK II smart drill", language: row.language, kind: row.stage === "review" ? "followup" : "practice", difficulty: row.difficulty,
      results: [{ question: body.question, options: body.options, yourAnswer: choice, correctAnswer: body.answer, isCorrect: correct, weakness: body.weakness, explanation: body.explanation, domain: row.domain, number: row.number }],
    });
  } catch (err) {
    console.error("[Drill] could not save the answer:", err.message);
  }
  return { questionId: row.id, correct, answer: body.answer, explanation: body.explanation, tip: body.tip, weakness: body.weakness };
}

module.exports = { variants, review, check, toItem, keepVerified, runs, mapPool, DrillError, MAX_GENERATED_PER_REQUEST, PER_WRONG, PER_NUMBER, GENERATION_CONCURRENCY, TABLE };
