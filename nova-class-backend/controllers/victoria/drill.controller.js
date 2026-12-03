// Smart Drill API (/api/kmate/drill/*): ① AI 변형, ② 약점 반복 and one-question grading. The rules live in services/topik/drill.js;
// this file connects them to the K-Mate question pipeline, the question bank and the model that checks generated answers.
const pool = require("../../config/db");
const drill = require("../../services/topik/drill");
const questionBank = require("../../services/topik/questionBank");
const { completeText } = require("../../services/ai/openaiText");

// The model solves each new question without its answer; a question it answers differently is not served. Level 5~6 Korean
// needs a strong model (gpt-4o-mini disagreed with good questions), and a long list made the model lose its place, so questions
// go VERIFY_BATCH at a time and every answer names its question.
const VERIFY_MODEL = process.env.DRILL_VERIFY_MODEL || "gpt-4o";
const VERIFY_BATCH = 5;
const VERIFY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["answers"],
  properties: {
    answers: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["question", "answer"],
        properties: { question: { type: "integer" }, answer: { type: "string", enum: ["A", "B", "C", "D"] } },
      },
    },
  },
};

async function solveBatch(questions) {
  const listing = questions.map((q, i) => [
    `Question ${i + 1}: ${q.question}`,
    q.passage ? `Passage:\n${q.passage}` : "",
    `Options:\n${q.options.map((o, j) => `${"ABCD"[j]}) ${String(o).replace(/^[A-D]\)\s*/, "")}`).join("\n")}`,
  ].filter(Boolean).join("\n")).join("\n\n");
  const completion = await completeText({
    model: VERIFY_MODEL,
    maxTokens: 300,
    messages: [
      { role: "system", content: "You are a careful TOPIK II test taker. For each question, choose the single best option. Give one entry per question with its question number." },
      { role: "user", content: listing },
    ],
    responseFormat: { type: "json_schema", json_schema: { name: "drill_answers", strict: true, schema: VERIFY_SCHEMA } },
  });
  const entries = JSON.parse(completion.choices?.[0]?.message?.content || "{}").answers || [];
  const byQuestion = new Map(entries.map(e => [e.question, e.answer]));
  return questions.map((_, i) => byQuestion.get(i + 1) ?? null);
}

/** One letter per question, or null where the check could not answer (that question is then served unchecked). */
async function verifyAnswers(questions) {
  const batches = [];
  for (let i = 0; i < questions.length; i += VERIFY_BATCH) batches.push(questions.slice(i, i + VERIFY_BATCH));
  const results = await Promise.all(batches.map(batch => solveBatch(batch).catch(err => {
    console.error("[Drill] answer check failed for a batch:", err.message);
    return batch.map(() => null);
  })));
  return results.flat();
}

const deps = () => ({
  pool,
  // required here, not at the top, so the K-Mate controller (and its model clients) load only when a drill runs
  makeQuestions: args => require("./kmate.controller").makeQuizQuestions(args),
  countBanked: key => questionBank.countByNumber(pool, key),
  verify: process.env.DRILL_VERIFY === "off" ? null : verifyAnswers,
});

function send(res, run) {
  return run.then(body => res.json(body)).catch(err => {
    if (err instanceof drill.DrillError) return res.status(err.status).json({ error: err.message });
    console.error("[Drill] failed:", err.message);
    res.status(500).json({ error: "Smart Drill could not prepare the questions. Please try again." });
  });
}

// POST /api/kmate/drill/variants  { domain, start, end, difficulty, language, perNumber?, excludeIds? } -> { items, total, generated, shortage }
exports.variants = (req, res) => send(res, drill.variants(deps(), { userId: req.user.id, ...pick(req.body, ["domain", "start", "end", "difficulty", "language", "perNumber", "excludeIds"]) }));

// POST /api/kmate/drill/review  { wrongIds, difficulty, language, excludeIds, perWrong? } -> { items, total, generated, shortage, focus }
exports.review = (req, res) => send(res, drill.review(deps(), { userId: req.user.id, ...pick(req.body, ["wrongIds", "difficulty", "language", "excludeIds", "perWrong"]) }));

// POST /api/kmate/drill/check  { id, answer: "A".."D" } -> { questionId, correct, answer, explanation, tip, weakness }
exports.check = (req, res) => send(res, drill.check(deps(), { userId: req.user.id, ...pick(req.body, ["id", "answer"]) }));

function pick(body, keys) {
  const out = {};
  for (const key of keys) if (body && body[key] !== undefined) out[key] = body[key];
  return out;
}

exports.verifyAnswers = verifyAnswers;
