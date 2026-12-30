// Smart Drill (services/topik/drill.js): answers stay on the server, one question per number, review by question type,
// a cap on new questions per request, and the blind answer check. The DB and the model are doubles.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const drill = require("../services/topik/drill");
const quizStore = require("../services/topik/quizStore");
const openaiText = require("../services/ai/openaiText");
const { verifyAnswers } = require("../controllers/victoria/drill.controller");

// Just enough of MySQL for topik_drill_items.
function fakePool() {
  const rows = new Map();
  return {
    rows,
    async query(sql, params = []) {
      if (sql.startsWith("CREATE TABLE")) return [[]];
      if (sql.startsWith("INSERT INTO topik_drill_items")) {
        const [id, user_id, stage, domain, number, type_key, difficulty, language, body] = params;
        rows.set(id, { id, user_id, stage, domain, number, type_key, difficulty, language, body });
        return [{ affectedRows: 1 }];
      }
      if (sql.includes("WHERE user_id = ? AND id IN")) {
        const [userId, ...ids] = params;
        return [ids.map(id => rows.get(id)).filter(r => r && r.user_id === userId)];
      }
      if (sql.includes("WHERE id = ? AND user_id = ?")) {
        const r = rows.get(params[0]);
        return [r && r.user_id === params[1] ? [r] : []];
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  };
}

// A question the K-Mate pipeline would return for this number.
const question = (number, answer = "B", extra = {}) => ({
  number, question: `${number}번 문제`, passage: "지문", options: ["A) 가", "B) 나", "C) 다", "D) 라"],
  answer, explanation: "해설", tip: "팁", weakness: `point ${number}`, ...extra,
});

function deps({ banked = new Map(), make, verify = null } = {}) {
  const calls = [];
  return {
    calls,
    pool: fakePool(),
    countBanked: async () => banked,
    makeQuestions: async (args) => {
      calls.push(args);
      if (make) return make(args);
      return Array.from({ length: args.count }, (_, i) => question(args.startQuestion + i));
    },
    verify,
  };
}

const SECRET_FIELDS = ["answer", "explanation", "tip", "weakness"];

test("① gives one question per number and never puts the answer, explanation, tip or weak point in the list", async () => {
  const d = deps();
  const out = await drill.variants(d, { userId: 5, domain: "reading", start: 13, end: 15, difficulty: "hard", language: "my" });
  assert.deepEqual(out.items.map(i => i.number), [13, 14, 15]);
  assert.deepEqual(out.shortage, []);
  for (const item of out.items) {
    for (const field of SECRET_FIELDS) assert.equal(field in item, false, `${field} leaked`);
    assert.match(item.id, /^dq_[a-f0-9]{20}$/);
    assert.match(item.typeLabel, /13~15번/);
  }
  assert.deepEqual(d.calls[0], { topic: "TOPIK II smart drill", count: 3, language: "my", difficulty: "hard", domain: "reading", startQuestion: 13, endQuestion: 15, pastExamples: true });
  const stored = JSON.parse(d.pool.rows.get(out.items[0].id).body);
  assert.equal(stored.answer, "B");                                       // the answer is kept on the server
});

test("① asks the model for at most 20 new numbers at once; the rest, and numbers it could not make, are shortage", async () => {
  const d = deps({ make: args => Array.from({ length: args.count }, (_, i) => question(args.startQuestion + i)).filter(q => q.number !== 3) });
  const out = await drill.variants(d, { userId: 5, domain: "reading", start: 1, end: 25 });
  assert.equal(d.calls.reduce((n, c) => n + c.count, 0), 20);
  assert.deepEqual(out.shortage, [3, 21, 22, 23, 24, 25]);
  assert.equal(out.limit, 20);
  assert.deepEqual(out.overLimit, [21, 22, 23, 24, 25]);                   // left out only for the cap, not 3 (the model failed it)

  const banked = new Map([[21, 2], [22, 1]]);                              // numbers the bank holds do not count against the cap
  const d2 = deps({ banked });
  const out2 = await drill.variants(d2, { userId: 5, domain: "reading", start: 1, end: 22 });
  assert.deepEqual(out2.shortage, []);
  assert.deepEqual(out2.overLimit, []);
});

test("① serves only questions the model answers the same way without seeing the answer, and serves them all if that check fails", async () => {
  const verify = async qs => qs.map((q, i) => (i === 1 ? "D" : "B"));
  const out = await drill.variants(deps({ verify }), { userId: 5, domain: "listening", start: 4, end: 6 });
  assert.deepEqual(out.items.map(i => i.number), [4, 6]);
  assert.deepEqual(out.shortage, [5]);

  const broken = async () => { throw new Error("no key"); };
  const out2 = await drill.variants(deps({ verify: broken }), { userId: 5, domain: "listening", start: 4, end: 6 });
  assert.equal(out2.items.length, 3);
});

test("① refuses a range outside the section or the wrong way round", async () => {
  await assert.rejects(drill.variants(deps(), { userId: 5, domain: "reading", start: 0, end: 3 }), e => e.status === 400);
  await assert.rejects(drill.variants(deps(), { userId: 5, domain: "reading", start: 9, end: 2 }), e => e.status === 400);
  await assert.rejects(drill.variants(deps(), { userId: 5, domain: "math", start: 1, end: 2 }), e => e.status === 400);
});

test("② makes two questions per wrong answer of that question type, decided on the server from the ids", async () => {
  const d = deps({ make: args => Array.from({ length: args.count }, () => question(undefined)) });
  const first = await drill.variants({ ...d, makeQuestions: async a => Array.from({ length: a.count }, (_, i) => question(a.startQuestion + i)) },
    { userId: 5, domain: "reading", start: 13, end: 15 });
  const wrong = first.items.slice(0, 2).map(i => i.id);                    // 13 and 14: both 문장 순서 배열 (13~15)
  const out = await drill.review(d, { userId: 5, wrongIds: wrong, excludeIds: first.items.map(i => i.id) });
  assert.equal(d.calls.length, 1);
  assert.equal(d.calls[0].count, 4);
  assert.equal(d.calls[0].startQuestion, 13);
  assert.equal(d.calls[0].endQuestion, 15);
  assert.deepEqual(d.calls[0].focus, ["point 13", "point 14"]);           // weak points come from the stored questions
  assert.equal(out.items.length, 4);
  assert.deepEqual(out.focus.map(f => f.label), ["13~15번 · 문장 순서 배열"]);
  for (const item of out.items) for (const field of SECRET_FIELDS) assert.equal(field in item, false);
});

test("② ignores ids that are not this student's and refuses when none are", async () => {
  const d = deps();
  const mine = await drill.variants(d, { userId: 5, domain: "reading", start: 1, end: 1 });
  await assert.rejects(drill.review(d, { userId: 6, wrongIds: [mine.items[0].id] }), e => e.status === 404);
  await assert.rejects(drill.review(d, { userId: 5, wrongIds: ["not-an-id"] }), e => e.status === 400);
});

test("grading returns the answer and explanation only now, and stores the answer for the weakness records", async (t) => {
  const saved = [];
  const original = quizStore.saveAttempt;
  quizStore.saveAttempt = async (pool, attempt) => { saved.push(attempt); return { attemptId: 1 }; };
  t.after(() => { quizStore.saveAttempt = original; });

  const d = deps();
  const { items } = await drill.variants(d, { userId: 5, domain: "reading", start: 14, end: 14, language: "en" });
  const wrong = await drill.check(d, { userId: 5, id: items[0].id, answer: "a" });
  assert.deepEqual(wrong, { questionId: items[0].id, correct: false, answer: "B", explanation: "해설", tip: "팁", weakness: "point 14" });
  const right = await drill.check(d, { userId: 5, id: items[0].id, answer: "B" });
  assert.equal(right.correct, true);
  assert.equal(saved.length, 2);
  assert.equal(saved[0].kind, "practice");
  assert.equal(saved[0].results[0].number, 14);
  assert.equal(saved[0].results[0].domain, "reading");

  await assert.rejects(drill.check(d, { userId: 6, id: items[0].id, answer: "B" }), e => e.status === 404);
  await assert.rejects(drill.check(d, { userId: 5, id: items[0].id, answer: "E" }), e => e.status === 400);
});

test("grading still answers when the weakness records cannot be saved", async (t) => {
  const original = quizStore.saveAttempt;
  quizStore.saveAttempt = async () => { throw new Error("db down"); };
  t.after(() => { quizStore.saveAttempt = original; });
  const d = deps();
  const { items } = await drill.variants(d, { userId: 5, domain: "reading", start: 2, end: 2 });
  assert.equal((await drill.check(d, { userId: 5, id: items[0].id, answer: "B" })).correct, true);
});

test("the blind answer check sends no answers, asks 5 at a time and matches answers by question number", async () => {
  const sent = [];
  openaiText.setClientForTests({ chat: { completions: { create: async (req) => {
    sent.push(req);
    const count = (req.messages[1].content.match(/^Question \d+:/gm) || []).length;
    // answers come back out of order; the number says which question each one is for
    const answers = Array.from({ length: count }, (_, i) => ({ question: count - i, answer: "B" }));
    return { choices: [{ message: { content: JSON.stringify({ answers }) } }] };
  } } } });
  const answers = await verifyAnswers(Array.from({ length: 7 }, (_, i) => question(i + 1)));
  assert.equal(sent.length, 2);                                            // 7 questions -> 5 + 2
  assert.deepEqual(answers, ["B", "B", "B", "B", "B", "B", "B"]);
  assert.equal(sent[0].response_format.json_schema.strict, true);
  assert.equal(sent[0].model, "gpt-4o");
  assert.doesNotMatch(sent[0].messages[1].content, /해설|point 1|answer/i);
});

test("a batch the check cannot answer is served unchecked instead of thrown away", async () => {
  let call = 0;
  openaiText.setClientForTests({ chat: { completions: { create: async () => {
    call += 1;
    if (call === 1) throw new Error("timeout");
    return { choices: [{ message: { content: JSON.stringify({ answers: [{ question: 1, answer: "D" }] }) } }] };
  } } } });
  const qs = Array.from({ length: 6 }, (_, i) => question(i + 1));
  const solved = await verifyAnswers(qs);
  assert.deepEqual(solved, [null, null, null, null, null, "D"]);
  const kept = await drill.keepVerified(qs, async () => solved);
  assert.deepEqual(kept.map(q => q.number), [1, 2, 3, 4, 5]);              // 6 was answered D against B
});

// ---- from captain-teemo's Smart Drill: excludeIds in ①, perNumber / perWrong, parallel writing, past-exam examples ----

test("① leaves out a question already seen in this drill and gets that number a new one (one more try only)", async () => {
  const d = deps();
  const first = await drill.variants(d, { userId: 5, domain: "reading", start: 3, end: 4 });
  let round = 0;
  const d2 = { ...d, calls: [], makeQuestions: async a => {
    round++;
    // the bank hands out the same question for 3 first (already seen), then a new one
    return Array.from({ length: a.count }, (_, i) => question(a.startQuestion + i, "B", round === 1 ? {} : { question: `${a.startQuestion + i}번 새 문제` }));
  } };
  const out = await drill.variants(d2, { userId: 5, domain: "reading", start: 3, end: 4, excludeIds: first.items.map(i => i.id) });
  const seen = new Set(first.items.map(i => i.question));
  assert.equal(out.items.length, 2);
  assert.equal(out.items.some(i => seen.has(i.question)), false);
  assert.equal(round, 2);                                                  // one retry, for the numbers that came back seen
});

test("① perNumber gives that many different questions for each number; out-of-range counts are refused", async () => {
  let round = 0;
  const d = deps({ make: a => { round++; return Array.from({ length: a.count }, (_, i) => question(a.startQuestion + i, "B", { question: `${a.startQuestion + i}번 #${round}` })); } });
  const out = await drill.variants(d, { userId: 5, domain: "reading", start: 1, end: 2, perNumber: 2 });
  assert.deepEqual(out.items.map(i => i.number), [1, 1, 2, 2]);
  assert.equal(new Set(out.items.map(i => i.question)).size, 4);
  await assert.rejects(drill.variants(deps(), { userId: 5, domain: "reading", start: 1, end: 2, perNumber: 4 }), e => e.status === 400);
  await assert.rejects(drill.review(deps(), { userId: 5, wrongIds: ["dq_aaaaaaaaaaaaaaaaaaaa"], perWrong: 0 }), e => e.status === 400);
});

test("① writes runs of numbers at the same time (at most GENERATION_CONCURRENCY), and passes pastExamples", async () => {
  let running = 0, peak = 0;
  const d = deps({ make: async a => {
    running++; peak = Math.max(peak, running);
    await new Promise(r => setTimeout(r, 5));
    running--;
    return Array.from({ length: a.count }, (_, i) => question(a.startQuestion + i));
  } });
  // 1~20 is cut into five requests of four numbers
  await drill.variants(d, { userId: 5, domain: "reading", start: 1, end: 20 });
  assert.deepEqual(d.calls.map(c => [c.startQuestion, c.endQuestion]), [[1, 4], [5, 8], [9, 12], [13, 16], [17, 20]]);
  assert.ok(peak > 1, "runs were written one after another");
  assert.ok(peak <= drill.GENERATION_CONCURRENCY);
  assert.ok(d.calls.every(c => c.pastExamples === true));
});

test("② perWrong sets how many new questions each wrong answer gets, and different types are written at the same time", async () => {
  const d = deps();
  const first = await drill.variants(d, { userId: 5, domain: "reading", start: 1, end: 14 });
  const wrong = [first.items[0].id, first.items[12].id];                    // 1 (빈칸 문법) and 13 (문장 순서 배열): two types
  let running = 0, peak = 0;
  const d2 = { ...d, calls: [], makeQuestions: async a => {
    d2.calls.push(a);
    running++; peak = Math.max(peak, running);
    await new Promise(r => setTimeout(r, 5));
    running--;
    return Array.from({ length: a.count }, () => question(undefined, "B", { question: `review ${Math.random()}` }));
  } };
  const out = await drill.review(d2, { userId: 5, wrongIds: wrong, perWrong: 1 });
  assert.equal(d2.calls.length, 2);
  assert.deepEqual(d2.calls.map(c => c.count), [1, 1]);
  assert.equal(peak, 2);
  assert.equal(out.items.length, 2);
});

// The past papers are private and stay out of this public repository, so this test only runs where they are present.
const hasPastExams = fs.existsSync(path.join(__dirname, "../data/topik/past"));
test("past exams give real questions of a number as examples, never a withheld passage or a picture-only question", { skip: !hasPastExams }, () => {
  const pastExams = require("../services/topik/pastExams");
  const reading1 = pastExams.examplesFor("reading", 1);
  assert.ok(reading1.length >= 1 && reading1.length <= 2);
  assert.ok(reading1.every(q => q.number === 1 && q.options.length === 4 && /^[A-D]$/.test(q.answer)));
  assert.deepEqual(pastExams.examplesFor("reading", 23).filter(q => q.round === 102), []);   // 102회 23번: passage withheld
  assert.deepEqual(pastExams.examplesFor("listening", 1), []);                                // 듣기 1번: options are pictures
  const text = pastExams.examplesText("reading", [1, 2]);
  assert.match(text, /Instruction: /);
  assert.match(text, /Answer: [A-D]/);
});

test("weak types: answers per number are grouped by their question type (number range), weakest first", () => {
  const types = quizStore.groupByType([
    { domain: "reading", question_number: 13, asked: 2, wrong: 1, last_seen: "2026-12-01" },
    { domain: "reading", question_number: 14, asked: 1, wrong: 1, last_seen: "2026-12-02" },
    { domain: "listening", question_number: 4, asked: 4, wrong: 1, last_seen: "2026-12-02" },
    { domain: "reading", question_number: 1, asked: 3, wrong: 0, last_seen: "2026-12-02" },
  ]);
  assert.deepEqual(types.map(t => [t.domain, t.label, t.start, t.end, t.wrong, t.accuracy]), [
    ["reading", "13~15번 · 문장 순서 배열", 13, 15, 2, 33],
    ["listening", types[1].label, types[1].start, types[1].end, 1, 75],
  ]);
  assert.ok(types[1].start <= 4 && types[1].end >= 4);
});
