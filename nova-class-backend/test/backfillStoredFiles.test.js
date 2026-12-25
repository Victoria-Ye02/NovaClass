// Files uploaded before the database kept copies exist only on the computer that received them, until this script has run.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const pool = require("../config/db");
const { memoryDatabase } = require("./helpers/memoryDatabase");

const storePath = require.resolve("../services/files/fileStore");
const scriptPath = require.resolve("../scripts/backfill_stored_files");
const { query: originalQuery, execute: originalExecute } = pool;
test.afterEach(() => { Object.assign(pool, { query: originalQuery, execute: originalExecute }); });

// submission_files is left out on purpose: the app creates that table when the first homework is handed in.
const FILE_COLUMNS = {
  materials: "file_path",
  material_files: "file_path",
  assignment_files: "file_path",
  class_posts: "image_path",
  resources: "file_path",
  submissions: "file_path",
  leave_requests: "attachment_path",
};
const FILES = Object.keys(FILE_COLUMNS).map(table => `${table}.txt`).sort();
const UPLOADED_AT = Date.parse("2026-08-01T09:30:00Z");

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "backfill-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// A database where every table names one file, and the uploads folder that holds those files.
async function setUp(t) {
  Object.assign(pool, memoryDatabase());
  delete require.cache[storePath];                                       // a fresh "tables are ready" state per test
  delete require.cache[scriptPath];
  const { localPath, fileVersion } = require(storePath);
  const { backfill } = require(scriptPath);
  const dir = tempDir(t);
  for (const [table, column] of Object.entries(FILE_COLUMNS)) {
    await pool.query(`CREATE TABLE ${table} (${column} TEXT)`);
    await pool.query(`INSERT INTO ${table} VALUES (?), (NULL)`, [`${table}.txt`]);
    fs.writeFileSync(path.join(dir, `${table}.txt`), `contents of ${table}`);
    fs.utimesSync(path.join(dir, `${table}.txt`), new Date(UPLOADED_AT), new Date(UPLOADED_AT));
  }
  const readFromEmptyDisk = async name => {
    const restored = await localPath(name, tempDir(t));
    return fs.existsSync(restored) ? fs.readFileSync(restored, "utf8") : null;
  };
  return { dir, backfill, fileVersion, readFromEmptyDisk };
}

test("without --apply it only tells what it would copy", async t => {
  const { dir, backfill, readFromEmptyDisk } = await setUp(t);

  const report = await backfill({ dir });

  assert.deepEqual(report.copied.sort(), FILES);
  assert.equal(report.bytes, FILES.reduce((sum, name) => sum + fs.statSync(path.join(dir, name)).size, 0));
  assert.equal(await readFromEmptyDisk("materials.txt"), null);
});

test("--apply copies every file the app refers to, with the time it was uploaded", async t => {
  const { dir, backfill, fileVersion, readFromEmptyDisk } = await setUp(t);

  await backfill({ dir, apply: true });

  for (const name of FILES) {
    assert.equal(await readFromEmptyDisk(name), `contents of ${path.parse(name).name}`);
    assert.equal((await fileVersion(name)).mtimeMs, UPLOADED_AT);
  }
});

test("a file this computer does not have is reported as missing", async t => {
  const { dir, backfill } = await setUp(t);
  await pool.query("INSERT INTO materials VALUES ('lost.pdf')");

  const report = await backfill({ dir, apply: true });

  assert.deepEqual(report.missing, ["lost.pdf"]);
  assert.deepEqual(report.copied.sort(), FILES);
});

test("a second run leaves the stored copies alone", async t => {
  const { dir, backfill, readFromEmptyDisk } = await setUp(t);
  await backfill({ dir, apply: true });
  fs.writeFileSync(path.join(dir, "materials.txt"), "changed on this computer");

  const report = await backfill({ dir, apply: true });

  assert.deepEqual([report.copied, report.alreadyStored.sort()], [[], FILES]);
  assert.equal(await readFromEmptyDisk("materials.txt"), "contents of materials");
});

test("a file that two tables refer to is copied once", async t => {
  const { dir, backfill } = await setUp(t);
  await pool.query("INSERT INTO resources VALUES ('materials.txt')");

  const report = await backfill({ dir, apply: true });

  assert.deepEqual(report.copied.sort(), FILES);
});
