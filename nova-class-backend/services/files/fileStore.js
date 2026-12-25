const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { pipeline } = require("node:stream/promises");
const pool = require("../../config/db");
const { isUploadInUse } = require("../access/uploadAccess");

// Keeps a copy of every uploaded file in the database. The uploads folder is only a working copy: Render's free plan
// wipes the disk on every restart, and localPath() then brings a file back the first time somebody needs it.
// The tables are created on first use (CREATE TABLE IF NOT EXISTS); scripts/setup_db.js has the same DDL.
const TABLES = [
  `CREATE TABLE IF NOT EXISTS stored_files (
    name VARCHAR(255) NOT NULL PRIMARY KEY,
    size BIGINT NOT NULL,
    modified_ms DOUBLE NOT NULL,
    sha256 CHAR(64) NOT NULL,
    chunk_count INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS stored_file_chunks (
    name VARCHAR(255) NOT NULL,
    seq INT NOT NULL,
    data MEDIUMBLOB NOT NULL,
    PRIMARY KEY (name, seq)
  )`,
];

const MB = 1024 * 1024;
const CHUNK_BYTES = MB;                                                  // TiDB takes at most 6 MB per row
const READS_AT_ONCE = 4;                                                 // of the pool's 10 connections
const DEFAULT_LIMIT_MB = 2048;                                           // TiDB's free plan holds 5 GB and refuses every connection once it is full
const UPLOADS_DIR = path.join(__dirname, "../../uploads");

let ready = null;
function ensureTables() {
  if (!ready) ready = TABLES.reduce((chain, sql) => chain.then(() => pool.query(sql)), Promise.resolve()).catch(err => { ready = null; throw err; });
  return ready;
}

async function findStored(name) {
  try {
    const [rows] = await pool.query("SELECT size, modified_ms, sha256, chunk_count FROM stored_files WHERE name = ?", [name]);
    return rows[0] || null;
  } catch (err) {
    if (err.code === "ER_NO_SUCH_TABLE") return null;                    // nothing was ever stored in this database
    throw err;
  }
}

async function storedNames() {
  try {
    const [rows] = await pool.query("SELECT name FROM stored_files");
    return new Set(rows.map(row => row.name));
  } catch (err) {
    if (err.code === "ER_NO_SUCH_TABLE") return new Set();
    throw err;
  }
}

async function assertRoomFor(bytes) {
  const limitMb = Number(process.env.UPLOAD_STORAGE_LIMIT_MB) || DEFAULT_LIMIT_MB;
  const [rows] = await pool.query("SELECT COALESCE(SUM(size), 0) AS used FROM stored_files");
  if (Number(rows[0].used) + bytes > limitMb * MB) {
    throw new Error(`File storage is full (${limitMb} MB). Delete files you no longer need, then try again.`);
  }
}

async function saveFile(name, filePath) {
  const { size, mtimeMs } = await fs.promises.stat(filePath);
  await assertRoomFor(size);

  const hash = crypto.createHash("sha256");
  let chunkCount = 0;
  for await (const chunk of fs.createReadStream(filePath, { highWaterMark: CHUNK_BYTES })) {
    hash.update(chunk);
    // execute() sends the bytes as they are; query() would write them into the SQL as text, twice as long.
    await pool.execute("REPLACE INTO stored_file_chunks (name, seq, data) VALUES (?, ?, ?)", [name, chunkCount, chunk]);
    chunkCount += 1;
  }
  // Written last, so a half-stored file is never found by readers.
  await pool.query(
    "REPLACE INTO stored_files (name, size, modified_ms, sha256, chunk_count) VALUES (?, ?, ?, ?, ?)",
    [name, size, mtimeMs, hash.digest("hex"), chunkCount]
  );
}

// Takes what multer leaves in req.file or req.files. Call it before the row that mentions the file is inserted: when it
// throws, nothing was kept and the upload can be reported as failed.
async function saveUploads(files) {
  const uploads = [files].flat().filter(Boolean);
  if (!uploads.length) return;
  await ensureTables();
  try {
    for (const file of uploads) await saveFile(file.filename, file.path);
  } catch (err) {
    await deleteCopies(uploads.map(file => file.filename)).catch(cleanupErr => console.error("[files] cleanup failed:", cleanupErr.message));
    throw err;
  }
}

async function deleteCopies(names) {
  for (const name of names) {
    for (const table of ["stored_files", "stored_file_chunks"]) {
      await pool.query(`DELETE FROM ${table} WHERE name = ?`, [name])
        .catch(err => { if (err.code !== "ER_NO_SUCH_TABLE") throw err; });
    }
  }
}

// Call it after the row that mentioned the file is gone: a file that another row still mentions is kept.
async function removeFiles(names) {
  for (const name of names.filter(Boolean)) {
    if (!await isUploadInUse(name)) await deleteCopies([name]);
  }
}

async function readChunk(name, seq) {
  const [rows] = await pool.query("SELECT data FROM stored_file_chunks WHERE name = ? AND seq = ?", [name, seq]);
  return rows[0]?.data ?? Buffer.alloc(0);                               // a missing piece fails the checksum below
}

async function* storedChunks(name, file) {
  const hash = crypto.createHash("sha256");
  const seqs = Array.from({ length: file.chunk_count }, (_, seq) => seq);
  while (seqs.length) {
    for (const chunk of await Promise.all(seqs.splice(0, READS_AT_ONCE).map(seq => readChunk(name, seq)))) {
      hash.update(chunk);
      yield chunk;
    }
  }
  if (hash.digest("hex") !== file.sha256) throw new Error(`The stored copy of ${name} is damaged`);
}

async function restore(name, filePath) {
  const file = await findStored(name);
  if (!file) return;
  const partPath = `${filePath}.${crypto.randomUUID()}.part`;            // nobody can open the file until it is complete
  try {
    await pipeline(storedChunks(name, file), fs.createWriteStream(partPath));
    await fs.promises.rename(partPath, filePath);
  } catch (err) {
    await fs.promises.rm(partPath, { force: true });
    throw err;
  }
}

// Where an uploaded file is on this server's disk, fetched from the database first when the disk does not have it.
// A file that is in neither place still gets a path, so callers check for it the way they always did.
const restoring = new Map();
async function localPath(name, dir = UPLOADS_DIR) {
  const safeName = path.basename(name);
  const filePath = path.join(dir, safeName);
  if (fs.existsSync(filePath)) return filePath;
  if (!restoring.has(filePath)) {
    restoring.set(filePath, restore(safeName, filePath).finally(() => restoring.delete(filePath)));
  }
  await restoring.get(filePath);
  return filePath;
}

// Size and time of the original upload. A restored copy has a new time on disk, so the recorded one wins.
async function fileVersion(name, dir = UPLOADS_DIR) {
  const safeName = path.basename(name);
  const stored = await findStored(safeName);
  if (stored) return { size: Number(stored.size), mtimeMs: stored.modified_ms };
  const { size, mtimeMs } = await fs.promises.stat(path.join(dir, safeName));
  return { size, mtimeMs };
}

module.exports = { TABLES, saveUploads, removeFiles, localPath, fileVersion, storedNames };
