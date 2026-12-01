const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcrypt");
const { findAccount, resetPassword } = require("../scripts/reset_password");

// A pool double that records every query and answers with the given rows.
function fakePool(rows = []) {
  const calls = [];
  return {
    calls,
    async query(sql, params) {
      calls.push({ sql, params });
      return sql.startsWith("UPDATE") ? [{ affectedRows: 1 }] : [rows];
    },
  };
}

test("an email is looked up by email, trimmed and lowercased like login does", async () => {
  const pool = fakePool([{ id: 5, name: "Ye", email: "ye@example.com", role: "student" }]);
  const user = await findAccount(pool, "  Ye@Example.com ");
  assert.equal(user.id, 5);
  assert.match(pool.calls[0].sql, /WHERE email = \?/);
  assert.deepEqual(pool.calls[0].params, ["ye@example.com"]);
});

test("a value without @ is looked up as the ID", async () => {
  const pool = fakePool([]);
  assert.equal(await findAccount(pool, "Student01"), null);
  assert.match(pool.calls[0].sql, /WHERE username = \?/);
  assert.deepEqual(pool.calls[0].params, ["student01"]);
});

test("the new password is stored as a bcrypt hash that login can check", async () => {
  const pool = fakePool();
  assert.equal(await resetPassword(pool, 5, "new-secret-1"), true);
  const [hash, id] = pool.calls[0].params;
  assert.equal(id, 5);
  assert.notEqual(hash, "new-secret-1");
  assert.equal(await bcrypt.compare("new-secret-1", hash), true);
});

test("a short password is refused before anything is written", async () => {
  const pool = fakePool();
  await assert.rejects(resetPassword(pool, 5, "short"), /at least 8/);
  assert.equal(pool.calls.length, 0);
});
