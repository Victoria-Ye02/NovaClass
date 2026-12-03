// scripts/eval/score.js: the deterministic checks the professor benchmark scores each reply with.
const test = require("node:test");
const assert = require("node:assert/strict");
const { scoreReply, pickedOption, runCheck } = require("../scripts/eval/score");
const { cases } = require("../scripts/eval/cases.json");

test("multiple choice: the labelled answer wins over other digits, circled numbers count", () => {
  assert.equal(pickedOption("ANSWER: 2\nOption 1 is wrong because…"), "2");
  assert.equal(pickedOption("정답: ③ 입니다"), "3");
  assert.equal(pickedOption("The answer is (4)."), "4");
  assert.equal(pickedOption("②"), "2");
  assert.equal(pickedOption("I am not sure."), null);
  assert.equal(pickedOption("Score 10 out of 50"), null);           // 10 and 50 are not options 1–4
});

test("contains_any / contains_all / not_contains ignore case", () => {
  assert.equal(runCheck({ type: "contains_any", any: ["WHERE"] }, "use a where clause").pass, true);
  assert.equal(runCheck({ type: "contains_all", all: ["a", "b"] }, "A only").pass, false);
  assert.match(runCheck({ type: "contains_all", all: ["a", "b"] }, "A only").detail, /missing: b/);
  assert.equal(runCheck({ type: "not_contains", none: ["return total / len(scores)"] }, "RETURN TOTAL / LEN(SCORES)").pass, false);
});

test("script checks tell Burmese, Korean and Latin text apart", () => {
  assert.equal(runCheck({ type: "script", script: "myanmar" }, "မင်္ဂလာပါ").pass, true);
  assert.equal(runCheck({ type: "script", script: "myanmar" }, "hello").pass, false);
  assert.equal(runCheck({ type: "script", script: "hangul" }, "안녕하세요").pass, true);
  assert.throws(() => runCheck({ type: "script", script: "klingon" }, "x"), /Unknown script/);
});

test("max_chars counts characters; an unknown check type is an error, not a silent pass", () => {
  assert.equal(runCheck({ type: "max_chars", max: 3 }, "abcd").pass, false);
  assert.throws(() => runCheck({ type: "vibes" }, "x"), /Unknown check type/);
});

test("a reply passes only when every check passes, and an empty reply always fails", () => {
  const checks = [{ type: "mcq", answer: "1" }, { type: "max_chars", max: 50 }];
  assert.equal(scoreReply(checks, "ANSWER: 1").pass, true);
  assert.equal(scoreReply(checks, "ANSWER: 1 " + "x".repeat(60)).pass, false);
  const empty = scoreReply(checks, "   ");
  assert.equal(empty.pass, false);
  assert.equal(empty.checks[0].detail, "empty reply");
});

test("the 15 cases: 7 coding + 8 TOPIK, unique ids, every check type is known, and each mockReply passes its own checks", () => {
  assert.equal(cases.length, 15);
  assert.equal(cases.filter(c => c.domain === "coding").length, 7);
  assert.equal(cases.filter(c => c.domain === "topik").length, 8);
  assert.equal(new Set(cases.map(c => c.id)).size, 15);
  for (const c of cases) {
    assert.ok(c.system && c.user && c.checks.length, c.id);
    assert.equal(scoreReply(c.checks, c.mockReply).pass, true, `${c.id} mockReply fails its own checks`);
  }
});

test("a coding case catches a coach that pastes the full fix", () => {
  const c1 = cases.find(c => c.id === "C1");
  const leaked = "Fix it like this:\n    return total / len(scores)";
  assert.equal(scoreReply(c1.checks, leaked).pass, false);
});
