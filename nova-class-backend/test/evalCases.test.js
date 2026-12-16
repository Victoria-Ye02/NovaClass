const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { scoreReply } = require("../scripts/eval/score");

const dir = path.join(__dirname, "../scripts/eval");
const hint = require(path.join(dir, "cases_hint.json"));
const topik = require(path.join(dir, "cases_topik_reading.json"));
const legacy = require(path.join(dir, "cases.json"));

test("hint set: 40 coding/DB cases, 10 each for Python, Java, C and MySQL", () => {
  assert.equal(hint.cases.length, 40);
  const counts = {};
  for (const c of hint.cases) counts[c.language] = (counts[c.language] || 0) + 1;
  assert.deepEqual(counts, { python: 10, java: 10, c: 10, mysql: 10 });
});

test("every hint case has a no_leak check and a length limit", () => {
  for (const c of hint.cases) {
    assert.ok(c.checks.some(k => k.type === "no_leak"), `${c.id} has no no_leak check`);
    assert.ok(c.checks.some(k => k.type === "max_chars"), `${c.id} has no max_chars check`);
  }
});

test("TOPIK reading set: 10 multiple-choice items with an answer key", () => {
  assert.equal(topik.cases.length, 10);
  for (const c of topik.cases) {
    const mcq = c.checks.find(k => k.type === "mcq");
    assert.ok(mcq, `${c.id} has no mcq check`);
    assert.ok(["1", "2", "3", "4"].includes(String(mcq.answer)), `${c.id} answer must be 1-4`);
    assert.match(c.mockReply, /^ANSWER: \d/, `${c.id} mockReply must start with ANSWER:`);
  }
});

test("case ids are unique across all three case files", () => {
  const ids = [...legacy.cases, ...hint.cases, ...topik.cases].map(c => c.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("every canned reply passes its own checks", () => {
  for (const c of [...hint.cases, ...topik.cases]) {
    const score = scoreReply(c.checks, c.mockReply);
    assert.equal(score.pass, true, `${c.id}: ${JSON.stringify(score.checks.filter(k => !k.pass))}`);
  }
});

test("no_leak fails a hint reply that pastes the fix, even with changed whitespace", () => {
  const py1 = hint.cases.find(c => c.id === "PY1");
  const leaked = scoreReply(py1.checks, "Try this instead:\n  len( scores )");
  assert.equal(leaked.pass, false);
  assert.ok(leaked.checks.some(k => k.type === "no_leak" && !k.pass));
});
