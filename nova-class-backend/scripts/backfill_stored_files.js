// Copies uploaded files that exist only on this computer into the database, where the server can get them back after a
// restart (see services/files/fileStore.js). New uploads are stored by the app itself. Safe to repeat: files that are
// already stored are left alone.
//   node scripts/backfill_stored_files.js            only lists what would be copied
//   node scripts/backfill_stored_files.js --apply    copies it
const fs = require("node:fs");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

const pool = require("../config/db");
const { saveUploads, storedNames } = require("../services/files/fileStore");

const UPLOADS_DIR = path.join(__dirname, "../uploads");

// Every column that holds an uploaded file name, the same ones as in services/access/uploadAccess.js.
const FILE_COLUMNS = [
  ["materials", "file_path"],
  ["material_files", "file_path"],
  ["assignment_files", "file_path"],
  ["class_posts", "image_path"],
  ["resources", "file_path"],
  ["submissions", "file_path"],
  ["submission_files", "file_path"],
  ["leave_requests", "attachment_path"],
];

async function namesIn([table, column]) {
  try {
    const [rows] = await pool.query(`SELECT DISTINCT ${column} AS name FROM ${table} WHERE ${column} IS NOT NULL`);
    return rows.map(row => row.name);
  } catch (err) {
    if (err.code === "ER_NO_SUCH_TABLE") return [];                      // the app has not needed this table yet
    throw err;
  }
}

async function backfill({ apply = false, dir = UPLOADS_DIR, log = () => {} } = {}) {
  const referenced = new Set((await Promise.all(FILE_COLUMNS.map(namesIn))).flat());
  const stored = await storedNames();
  const report = { copied: [], alreadyStored: [], missing: [], bytes: 0 };

  for (const name of referenced) {
    const filePath = path.join(dir, path.basename(name));
    if (stored.has(name)) {
      report.alreadyStored.push(name);
    } else if (!fs.existsSync(filePath)) {
      report.missing.push(name);
    } else {
      const { size } = fs.statSync(filePath);
      if (apply) await saveUploads({ filename: name, path: filePath });
      report.copied.push(name);
      report.bytes += size;
      log(`${apply ? "copied" : "would copy"}  ${name}  ${(size / 1024 / 1024).toFixed(1)} MB`);
    }
  }
  return report;
}

async function main() {
  const apply = process.argv.includes("--apply");
  const [[{ db }]] = await pool.query("SELECT DATABASE() AS db");
  console.log(`Database: ${db}`);
  const report = await backfill({ apply, log: console.log });
  for (const name of report.missing) console.log(`not on this computer  ${name}`);
  console.log(`\n${apply ? "Copied" : "Would copy"} ${report.copied.length} files (${(report.bytes / 1024 / 1024).toFixed(1)} MB), `
    + `${report.alreadyStored.length} already stored, ${report.missing.length} not on this computer.`);
  if (!apply && report.copied.length) console.log("Nothing was changed. Add --apply to copy them.");
  await pool.end();
}

if (require.main === module) main().catch(err => { console.error("❌", err.message); process.exit(1); });

module.exports = { backfill };
