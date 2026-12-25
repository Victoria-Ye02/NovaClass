const { DatabaseSync } = require("node:sqlite");

// Stands in for the connection pool and really runs the app's SQL in memory, so a test can check what ends up stored.
// Only for SQL that means the same in MySQL and SQLite.
function memoryDatabase() {
  const db = new DatabaseSync(":memory:");
  const run = async (sql, params = []) => {
    try {
      const statement = db.prepare(sql);
      if (/^\s*SELECT/i.test(sql)) return [statement.all(...params)];
      return [{ affectedRows: Number(statement.run(...params).changes) }];
    } catch (err) {
      if (/no such table/i.test(err.message)) err.code = "ER_NO_SUCH_TABLE";
      throw err;
    }
  };
  return {
    execute: run,
    query: async (sql, params = []) => {
      // mysql2 writes a Buffer into the SQL text as hex: twice the bytes to send and, measured on TiDB, 90 times the cost.
      if (params.some(Buffer.isBuffer)) throw new Error("send binary data with pool.execute, not pool.query");
      return run(sql, params);
    },
  };
}

module.exports = { memoryDatabase };
