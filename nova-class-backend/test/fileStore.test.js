const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const pool = require("../config/db");
const { memoryDatabase } = require("./helpers/memoryDatabase");

const storePath = require.resolve("../services/files/fileStore");
const { query: originalQuery, execute: originalExecute } = pool;

// An empty database and two "disks": the one a file is uploaded to, and the empty one the server has after a restart.
function setup(t) {
  Object.assign(pool, memoryDatabase());
  delete require.cache[storePath];                                       // a fresh "tables are ready" state per test
  const store = require(storePath);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "file-store-"));
  const disk = path.join(root, "before-restart");
  const emptyDisk = path.join(root, "after-restart");
  fs.mkdirSync(disk);
  fs.mkdirSync(emptyDisk);
  t.after(() => {
    Object.assign(pool, { query: originalQuery, execute: originalExecute });
    fs.rmSync(root, { recursive: true, force: true });
  });
  // What multer hands to a controller.
  const upload = (filename, content) => {
    const file = { filename, path: path.join(disk, filename) };
    fs.writeFileSync(file.path, content);
    return file;
  };
  return { store, disk, emptyDisk, upload };
}

const countRows = async table => (await pool.query(`SELECT COUNT(*) AS n FROM ${table}`))[0][0].n;

test("an uploaded file comes back byte for byte after the server's disk is wiped", async t => {
  const { store, emptyDisk, upload } = setup(t);
  const content = crypto.randomBytes(2.5 * 1024 * 1024);                 // more than one stored piece
  await store.saveUploads(upload("17-1.pdf", content));

  const restored = await store.localPath("17-1.pdf", emptyDisk);

  assert.equal(restored, path.join(emptyDisk, "17-1.pdf"));
  assert.ok(fs.readFileSync(restored).equals(content));
  assert.deepEqual(fs.readdirSync(emptyDisk), ["17-1.pdf"]);
});

test("no stored piece is bigger than the 6 MB TiDB accepts per row", async t => {
  const { store, upload } = setup(t);
  await store.saveUploads(upload("big.pdf", Buffer.alloc(13 * 1024 * 1024, 7)));

  const [[{ biggest }]] = await pool.query("SELECT MAX(LENGTH(data)) AS biggest FROM stored_file_chunks");
  assert.ok(biggest <= 5 * 1024 * 1024, `biggest piece is ${biggest} bytes`);
});

test("an empty file survives a restart too", async t => {
  const { store, emptyDisk, upload } = setup(t);
  await store.saveUploads(upload("empty.txt", ""));
  assert.equal(fs.readFileSync(await store.localPath("empty.txt", emptyDisk), "utf8"), "");
});

test("a file that is still on disk is used without asking the database", async t => {
  const { store, disk, upload } = setup(t);
  upload("a.pdf", "on disk");
  pool.query = async () => { throw new Error("must not ask the database"); };
  assert.equal(fs.readFileSync(await store.localPath("a.pdf", disk), "utf8"), "on disk");
});

test("a file nobody stored is just missing, even in a database without the storage tables", async t => {
  const { store, emptyDisk } = setup(t);
  const file = await store.localPath("never-uploaded.pdf", emptyDisk);
  assert.equal(file, path.join(emptyDisk, "never-uploaded.pdf"));
  assert.deepEqual(fs.readdirSync(emptyDisk), []);
});

test("a big file is fetched a few pieces at a time and still comes back in the right order", async t => {
  const { store, emptyDisk, upload } = setup(t);
  const content = crypto.randomBytes(9.5 * 1024 * 1024);
  await store.saveUploads(upload("big.pdf", content));
  const query = pool.query;
  let open = 0;
  let mostOpen = 0;
  pool.query = async (sql, params) => {
    mostOpen = Math.max(mostOpen, ++open);
    await new Promise(resolve => setTimeout(resolve, 10 - params[1] || 1));   // later pieces answer sooner
    open -= 1;
    return query(sql, params);
  };

  const restored = await store.localPath("big.pdf", emptyDisk);

  assert.ok(fs.readFileSync(restored).equals(content));
  assert.ok(mostOpen > 1, "one piece at a time is slow: every piece waits for the round trip of the one before it");
  assert.ok(mostOpen <= 5, `${mostOpen} of the 10 database connections for one file leaves too few for everyone else`);
});

test("several requests for the same missing file fetch it from the database once", async t => {
  const { store, emptyDisk, upload } = setup(t);
  await store.saveUploads(upload("a.pdf", "lesson"));
  const query = pool.query;
  let pieceReads = 0;
  pool.query = (sql, params) => {
    if (/SELECT .*FROM stored_file_chunks/s.test(sql)) pieceReads += 1;
    return query(sql, params);
  };

  const files = await Promise.all(Array.from({ length: 5 }, () => store.localPath("a.pdf", emptyDisk)));

  assert.equal(pieceReads, 1);
  for (const file of files) assert.equal(fs.readFileSync(file, "utf8"), "lesson");
});

for (const [damage, sql, params] of [
  ["a missing piece", "DELETE FROM stored_file_chunks WHERE seq = 1", []],
  ["changed bytes", "UPDATE stored_file_chunks SET data = ? WHERE seq = 0", [Buffer.from("something else")]],
]) {
  test(`a stored copy with ${damage} is refused and leaves nothing on disk`, async t => {
    const { store, emptyDisk, upload } = setup(t);
    await store.saveUploads(upload("a.pdf", crypto.randomBytes(1.5 * 1024 * 1024)));
    await pool.execute(sql, params);

    await assert.rejects(store.localPath("a.pdf", emptyDisk), /a\.pdf.*damaged/);
    assert.deepEqual(fs.readdirSync(emptyDisk), []);
  });
}

test("when one of several files cannot be stored, none of them is kept", async t => {
  const { store, upload } = setup(t);
  const execute = pool.execute;
  pool.execute = (sql, params) => {
    if (/INTO stored_file_chunks/.test(sql) && params[0] === "second.pdf" && params[1] === 1) throw new Error("connection lost");
    return execute(sql, params);
  };

  await assert.rejects(
    store.saveUploads([upload("first.pdf", "first"), upload("second.pdf", crypto.randomBytes(1.5 * 1024 * 1024))]),
    /connection lost/
  );
  assert.equal(await countRows("stored_files"), 0);
  assert.equal(await countRows("stored_file_chunks"), 0);
});

test("a file that would overfill the storage is refused before any of it is stored", async t => {
  const { store, emptyDisk, upload } = setup(t);
  process.env.UPLOAD_STORAGE_LIMIT_MB = "1";
  t.after(() => { delete process.env.UPLOAD_STORAGE_LIMIT_MB; });
  await store.saveUploads(upload("fits.pdf", Buffer.alloc(600 * 1024)));

  await assert.rejects(store.saveUploads(upload("too-much.pdf", Buffer.alloc(600 * 1024))), /storage is full/i);

  assert.equal(await countRows("stored_files"), 1);
  assert.equal(await countRows("stored_file_chunks"), 1);
  assert.equal(fs.statSync(await store.localPath("fits.pdf", emptyDisk)).size, 600 * 1024);
});

test("a removed file does not come back", async t => {
  const { store, emptyDisk, upload } = setup(t);
  await store.saveUploads([upload("a.pdf", "a"), upload("b.pdf", "b")]);

  await store.removeFiles(["a.pdf", null, undefined]);

  assert.equal(fs.existsSync(await store.localPath("a.pdf", emptyDisk)), false);
  assert.equal(fs.readFileSync(await store.localPath("b.pdf", emptyDisk), "utf8"), "b");
  assert.equal(await countRows("stored_file_chunks"), 1);
});

test("a file is kept while another lesson still uses it", async t => {
  const { store, emptyDisk, upload } = setup(t);
  await store.saveUploads(upload("shared.pdf", "lesson"));
  await pool.query("CREATE TABLE materials (class_id INT, file_path TEXT)");
  await pool.query("INSERT INTO materials VALUES (1, 'shared.pdf')");

  await store.removeFiles(["shared.pdf"]);

  assert.equal(fs.readFileSync(await store.localPath("shared.pdf", emptyDisk), "utf8"), "lesson");
});

test("removing a file works in a database without the storage tables", async t => {
  const { store } = setup(t);
  await store.removeFiles(["old.pdf"]);
});

test("a restored file still reports the size and time of the original upload", async t => {
  const { store, emptyDisk, upload } = setup(t);
  const file = upload("a.pdf", "lesson");
  fs.utimesSync(file.path, 1721600000.1234, 1721600000.1234);
  const original = fs.statSync(file.path);
  await store.saveUploads(file);
  await store.localPath("a.pdf", emptyDisk);

  assert.deepEqual(await store.fileVersion("a.pdf", emptyDisk), { size: 6, mtimeMs: original.mtimeMs });
});

test("a file that is only on disk reports what the disk says", async t => {
  const { store, disk, upload } = setup(t);
  const { size, mtimeMs } = fs.statSync(upload("old.pdf", "from before").path);
  assert.deepEqual(await store.fileVersion("old.pdf", disk), { size, mtimeMs });
});

test("a name with folders in it cannot reach outside the uploads folder", async t => {
  const { store, disk } = setup(t);
  assert.equal(await store.localPath("../../secret.txt", disk), path.join(disk, "secret.txt"));
});
