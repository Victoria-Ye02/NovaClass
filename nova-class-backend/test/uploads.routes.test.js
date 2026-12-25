process.env.JWT_SECRET = "uploads-test-secret";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const express = require("express");
const jwt = require("jsonwebtoken");

const pool = require("../config/db");
const createUploadsRouter = require("../routes/victoria/uploads.routes");
const { saveUploads } = require("../services/files/fileStore");
const { memoryDatabase } = require("./helpers/memoryDatabase");

const CLASS_ID = 1;
const TEACHER = 10;
const STUDENT = 20;
const OTHER_STUDENT = 21;
const OUTSIDER = 30;

// Everyone in the class may read these.
const CLASS_TABLES = ["materials", "material_files", "assignment_files", "class_posts", "resources"];
// Only the student who uploaded it and the class teacher may read these.
const PRIVATE_TABLES = ["submissions", "submission_files", "leave_requests"];

function tokenFor(userId) {
  return jwt.sign({ id: userId }, process.env.JWT_SECRET);
}

// Stands in for MySQL only: looks the file up by the table the query reads from.
function fakeQuery(sql, params) {
  const table = /FROM\s+(\w+)/i.exec(sql)[1];
  if (table === "classes") return [[{ teacher_id: TEACHER }]];
  if (table === "class_members") {
    return [[STUDENT, OTHER_STUDENT].includes(params[1]) ? [{ user_id: params[1] }] : []];
  }
  if (params[0] === `${table}.txt`) {
    const ownerId = PRIVATE_TABLES.includes(table) ? STUDENT : null;
    return [[{ class_id: CLASS_ID, owner_id: ownerId }]];
  }
  return [[]];
}

test.describe("GET /uploads/:file", () => {
  const originalQuery = pool.query;
  let server;
  let baseUrl;
  let root;

  test.before(async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "uploads-route-"));
    const dir = path.join(root, "uploads");
    fs.mkdirSync(dir);
    for (const table of [...CLASS_TABLES, ...PRIVATE_TABLES]) {
      fs.writeFileSync(path.join(dir, `${table}.txt`), `contents of ${table}`);
    }
    fs.writeFileSync(path.join(dir, "not-in-any-table.txt"), "orphan");
    fs.writeFileSync(path.join(root, "secret.txt"), "outside the uploads folder");

    const app = express();
    app.use("/uploads", createUploadsRouter(dir));
    await new Promise(resolve => { server = app.listen(0, resolve); });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  test.beforeEach(() => {
    pool.query = async (sql, params) => fakeQuery(sql, params);
  });

  test.after(async () => {
    pool.query = originalQuery;
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  });

  const get = (file, userId) => fetch(`${baseUrl}/uploads/${file}`, {
    headers: userId ? { Authorization: `Bearer ${tokenFor(userId)}` } : {},
  });

  for (const table of CLASS_TABLES) {
    const file = `${table}.txt`;

    test(`${table}: teacher and class members can read, outsiders cannot`, async () => {
      assert.equal((await get(file, TEACHER)).status, 200);
      const asStudent = await get(file, STUDENT);
      assert.equal(asStudent.status, 200);
      assert.equal(await asStudent.text(), `contents of ${table}`);
      assert.equal((await get(file, OUTSIDER)).status, 403);
    });
  }

  test("a file the disk has lost comes from its stored copy, but only for someone allowed to read it", async t => {
    const storage = memoryDatabase();
    pool.query = async (sql, params) => (/stored_file/.test(sql) ? storage.query(sql, params) : fakeQuery(sql, params));
    const originalExecute = pool.execute;
    pool.execute = storage.execute;
    t.after(() => { pool.execute = originalExecute; });
    const onDisk = path.join(root, "uploads", "submissions.txt");
    await saveUploads({ filename: "submissions.txt", path: onDisk });
    fs.rmSync(onDisk);

    assert.equal((await get("submissions.txt", OTHER_STUDENT)).status, 403);
    assert.equal(fs.existsSync(onDisk), false);

    const asOwner = await get("submissions.txt", STUDENT);
    assert.equal(asOwner.status, 200);
    assert.equal(await asOwner.text(), "contents of submissions");
  });

  for (const table of PRIVATE_TABLES) {
    const file = `${table}.txt`;

    test(`${table}: only the uploader and the teacher can read`, async () => {
      assert.equal((await get(file, STUDENT)).status, 200);
      assert.equal((await get(file, TEACHER)).status, 200);
      assert.equal((await get(file, OTHER_STUDENT)).status, 403);
      assert.equal((await get(file, OUTSIDER)).status, 403);
    });
  }

  test("a request without a token is refused and gets no file", async () => {
    const res = await get("materials.txt");
    assert.equal(res.status, 401);
    assert.doesNotMatch(await res.text(), /contents of/);
  });

  test("a forged token is refused", async () => {
    const forged = jwt.sign({ id: TEACHER }, "some-other-secret");
    const res = await fetch(`${baseUrl}/uploads/materials.txt?token=${forged}`);
    assert.equal(res.status, 401);
  });

  test("a token in the query string works, because <a> and <img> cannot send headers", async () => {
    const res = await fetch(`${baseUrl}/uploads/materials.txt?token=${tokenFor(STUDENT)}`);
    assert.equal(res.status, 200);
  });

  test("a file no table knows about is not served, even when it is on disk", async () => {
    assert.equal((await get("not-in-any-table.txt", TEACHER)).status, 404);
  });

  test("an encoded path cannot climb out of the uploads folder", async () => {
    const res = await get("..%2Fsecret.txt", TEACHER);
    assert.equal(res.status, 404);
    assert.doesNotMatch(await res.text(), /outside the uploads folder/);
  });

  test("a malformed file name is a 404, not a crash", async () => {
    assert.equal((await get("%E0%A4%A", TEACHER)).status, 404);
  });

  test("a table missing from an older database does not block files in the other tables", async () => {
    pool.query = async (sql, params) => {
      if (/FROM\s+submission_files/i.test(sql)) {
        throw Object.assign(new Error("Table doesn't exist"), { code: "ER_NO_SUCH_TABLE" });
      }
      return fakeQuery(sql, params);
    };
    assert.equal((await get("materials.txt", STUDENT)).status, 200);
    assert.equal((await get("submission_files.txt", STUDENT)).status, 404);
  });

  test("a database failure refuses the file", async () => {
    pool.query = async () => { throw new Error("db down"); };
    const res = await get("materials.txt", TEACHER);
    assert.equal(res.status, 500);
    assert.doesNotMatch(await res.text(), /contents of|db down/);
  });
});
