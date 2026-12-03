// 쓰기 클리닉 (TOPIK II writing 51–54), ported from the K-Mate project: question list, figures, request checks, and the
// coach's JSON calls with the OpenAI client replaced by a double.
const test = require("node:test");
const assert = require("node:assert/strict");
const openaiText = require("../services/ai/openaiText");
const { listWritingQuestions, readWritingImage, coachWriting } = require("../services/topik/writing");
const { TutorError } = require("../services/topik/writing/coachAi");
const { readCoachBody } = require("../controllers/victoria/writing.controller");

// A client double that answers each call with the next reply and records what it was sent.
function fakeClient(replies) {
  const calls = [];
  return {
    calls,
    chat: { completions: { create: async (request) => {
      calls.push(request);
      const reply = replies[Math.min(calls.length - 1, replies.length - 1)];
      return { choices: [{ message: { content: JSON.stringify(reply) } }] };
    } } },
  };
}

test("the list has every question of rounds 96 and 102, 51 to 54, without any model answer", () => {
  const items = listWritingQuestions("/topik/writing");
  assert.deepEqual(items.map(i => i.number).sort(), [51, 51, 52, 52, 53, 53, 54, 54]);
  assert.equal(JSON.stringify(items).includes("modelAnswer"), false);
  const chart = items.find(i => i.id === "w102_53");
  assert.equal(chart.imageUrl, "/topik/writing/102/images/w102_53.png");
  assert.match(chart.passage, /조사 기관/);
});

test("a figure is served only for its own round and only by its exact file name", () => {
  assert.ok(readWritingImage(102, "w102_53.png").length > 1000);
  assert.equal(readWritingImage(96, "w102_53.png"), null);
  assert.equal(readWritingImage(102, "../../../server.js"), null);
  assert.equal(readWritingImage(102, "w102_53.png/../x"), null);
});

test("a coach request is checked before any AI call", () => {
  assert.ok(readCoachBody({ stage: "hint", language: "my" }).request);
  assert.match(readCoachBody({ stage: "answer" }).problem, /stage must be/);
  assert.match(readCoachBody({ stage: "hint", language: "fr" }).problem, /language/);
  assert.match(readCoachBody({ stage: "grade", answers: { a: "x".repeat(201) } }).problem, /200/);
  assert.match(readCoachBody({ stage: "grade", answers: { c: "x" } }).problem, /answers/);
  assert.match(readCoachBody({ stage: "feedback", essay: "x".repeat(2001) }).problem, /2000/);
  assert.match(readCoachBody({ stage: "hint", extra: 1 }).problem, /Unknown field/);
});

test("a step the question does not have is refused without calling the AI", async () => {
  const client = fakeClient([{}]);
  openaiText.setClientForTests(client);
  await assert.rejects(coachWriting("w102_51", { stage: "chart_read" }), e => e instanceof TutorError && e.statusCode === 400);
  await assert.rejects(coachWriting("nope", { stage: "hint" }), e => e instanceof TutorError && e.statusCode === 404);
  assert.equal(client.calls.length, 0);
});

const hintReply = (role) => ({
  highlights: [{ text: "그런데", blank: "a", role }],
  blanks: {
    a: { direction: "a reason", clue: "그런데 shows a turn", formHint: "a -습니다 ending" },
    b: { direction: "a wish", clue: "time words", formHint: "a connective" },
  },
});

test("hint step: strict JSON schema, no model answers sent, and highlights kept only when they are in the passage", async () => {
  const reply = hintReply("signals a turn");
  reply.highlights.push({ text: "not in the passage", blank: "b", role: "x" });
  const client = fakeClient([reply]);
  openaiText.setClientForTests(client);
  const result = await coachWriting("w102_51", { stage: "hint", language: "en" });
  assert.equal(result.stage, "hint");
  assert.deepEqual(result.highlights.map(h => h.text), ["그런데"]);
  const sent = client.calls[0];
  assert.equal(sent.response_format.type, "json_schema");
  assert.equal(sent.response_format.json_schema.strict, true);
  assert.doesNotMatch(JSON.stringify(sent.messages), /model answers|reference answers/i);
});

test("an explanation left in Korean for an English learner is asked for once more, naming the problem", async () => {
  const client = fakeClient([hintReply("이유를 나타낸다"), hintReply("shows a reason follows")]);
  openaiText.setClientForTests(client);
  const result = await coachWriting("w102_51", { stage: "hint", language: "en" });
  assert.equal(client.calls.length, 2);
  assert.match(client.calls[1].messages.at(-1).content, /broke a rule/);
  assert.equal(result.highlights[0].role, "shows a reason follows");
});

test("grading an empty answer is refused, and a grade is scored out of the question's points with the model answers", async () => {
  openaiText.setClientForTests(fakeClient([{}]));
  await assert.rejects(coachWriting("w102_52", { stage: "grade", answers: { a: " ", b: "" } }), /답을 쓴 뒤/);

  const blank = { studentAnswer: "x", points: 9, contextFit: { level: "good", comment: "ok" }, corrections: [], corrected: "x", advanced: [] };
  const client = fakeClient([{ blanks: { a: blank, b: { ...blank, points: 3 } }, overall: { summary: "s", nextStep: "n" } }]);
  openaiText.setClientForTests(client);
  const result = await coachWriting("w102_52", { stage: "grade", answers: { a: "가", b: "나" }, language: "en" });
  assert.equal(result.score, 8);                          // 9 is clamped to 5, plus 3
  assert.equal(result.maxScore, 10);
  assert.ok(result.blanks.a.modelAnswers.length > 0);
  assert.match(JSON.stringify(client.calls[0].messages), /Official model answers/);
});

test("a missing API key becomes a 503 the page can explain", async () => {
  openaiText.setClientForTests({ chat: { completions: { create: async () => { throw Object.assign(new Error("bad key"), { status: 401 }); } } } });
  await assert.rejects(coachWriting("w102_51", { stage: "hint" }), e => e.statusCode === 503 && e.code === "TUTOR_NOT_CONFIGURED");
});
