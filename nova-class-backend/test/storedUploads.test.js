// Every place that takes, opens or deletes an uploaded file has to work with the copy in the database, because the
// server's disk does not survive a restart. The stored-file SQL runs for real here (see helpers/memoryDatabase.js).
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { once } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const express = require("express");

const pool = require("../config/db");
const { memoryDatabase } = require("./helpers/memoryDatabase");
const { saveUploads, localPath } = require("../services/files/fileStore");

// The controllers take these functions while they load, so the stand-ins have to be in place first.
let slideReaderGot = null;
require("../services/ai/pdfVision").ocrPdfPageText = async pdfPath => {
  slideReaderGot = fs.existsSync(pdfPath) ? fs.readFileSync(pdfPath, "utf8") : null;
  return "Normalization removes redundant data from a database design.";
};
require("../services/ai/openaiText").completeText = async () => ({
  choices: [{ message: { content: JSON.stringify({ narration: "Hello.", key_points: [] }) } }],
});

const classroom = require("../controllers/victoria/classroom.controller");
const lecture = require("../controllers/victoria/lecture.controller");
const posts = require("../controllers/victoria/posts.controller");
const assignments = require("../controllers/victoria/assignment.controller");
const resources = require("../controllers/victoria/resources.controller");
const attendance = require("../controllers/victoria/attendance.controller");

const USER = 2;
const UPLOADS_DIR = path.join(__dirname, "../uploads");
const { query: originalQuery, execute: originalExecute } = pool;
const originalFetch = global.fetch;
const storage = memoryDatabase();                                        // one for the whole file: every test uses its own file names

test.afterEach(() => {
  Object.assign(pool, { query: originalQuery, execute: originalExecute });
  global.fetch = originalFetch;
});

// Answers the app's other questions just well enough to let a request through. Returns every value the app wrote.
function useDatabase({ role = "teacher", row = {}, attachments = [], storageWorks = true } = {}) {
  const written = [];
  pool.query = async (sql, params = []) => {
    if (/stored_file/.test(sql)) return storage.query(sql, params);
    if (/^\s*(INSERT|UPDATE)/i.test(sql)) {
      written.push(...params);
      return [{ insertId: 1, affectedRows: 1 }];
    }
    if (/WHERE [\w.]+_path = \?/.test(sql)) return [[]];                 // no other row uses the file
    if (/FROM classes/.test(sql)) return [[{ id: 1, teacher_id: role === "teacher" ? USER : 99 }]];
    if (/FROM material_files/.test(sql)) return [attachments];
    if (/material_chat_cache|lecture_scripts/.test(sql)) return [[]];
    return [[{ id: 1, class_id: 1, title: "Lesson", ...row }]];
  };
  pool.execute = storageWorks ? storage.execute : async () => { throw new Error("storage is down"); };
  return written;
}

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "stored-uploads-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// What multer leaves behind for one uploaded file.
function uploaded(t, content, ext = ".txt") {
  const filename = crypto.randomUUID() + ext;
  const file = { filename, originalname: `notes${ext}`, mimetype: "text/plain", path: path.join(tempDir(t), filename) };
  fs.writeFileSync(file.path, content);
  t.after(() => fs.rmSync(path.join(UPLOADS_DIR, filename), { force: true }));   // a restored copy, if the test caused one
  return file;
}

async function call(handler, request) {
  const req = { user: { id: USER }, params: { id: "1", materialId: "1" }, query: {}, body: {}, ...request };
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await handler(req, res);
  return res;
}

async function isStored(name) {
  const [rows] = await storage.query("SELECT name FROM stored_files WHERE name = ?", [name]);
  return rows.length > 0;
}

const UPLOADS = [
  ["a new lesson and its attachment", "teacher", classroom.uploadMaterial, (a, b) => ({ body: { title: "T" }, files: { file: [a], files: [b] } })],
  ["attachments of a lesson without a main file", "teacher", classroom.uploadMaterial, (a, b) => ({ body: { title: "T" }, files: { files: [a, b] } })],
  ["new files of an edited lesson", "teacher", classroom.updateMaterial, (a, b) => ({ files: { file: [a], files: [b] } })],
  ["files of a new assignment", "teacher", assignments.createAssignment, (a, b) => ({ body: { title: "T", is_draft: 1 }, files: [a, b] })],
  ["files added to an assignment", "teacher", assignments.updateAssignment, (a, b) => ({ files: [a, b] })],
  ["a student's homework", "student", assignments.submitAssignment, (a, b) => ({ files: [a, b] })],
  ["the picture in a class post", "teacher", posts.createPost, a => ({ file: a })],
  ["a class resource", "teacher", resources.addResource, a => ({ body: { title: "T" }, file: a })],
  ["the attachment of a leave request", "student", attendance.createLeaveRequest, a => ({ body: { from_date: "2026-12-24", to_date: "2026-12-25" }, file: a })],
];

for (const [what, role, handler, request] of UPLOADS) {
  const sentFiles = files => files.slice(0, request.length);             // some forms take one file, the others two

  test(`${what}: still there after the server's disk is wiped`, async t => {
    useDatabase({ role });
    const files = sentFiles([uploaded(t, "first"), uploaded(t, "second")]);

    const res = await call(handler, request(...files));

    assert.ok(res.statusCode < 300, `${res.statusCode} ${JSON.stringify(res.body)}`);
    const emptyDisk = tempDir(t);
    const restored = await Promise.all(files.map(f => localPath(f.filename, emptyDisk)));
    assert.deepEqual(restored.map(p => fs.existsSync(p) && fs.readFileSync(p, "utf8")), sentFiles(["first", "second"]));
  });

  test(`${what}: the upload fails and leaves no record when the copy cannot be stored`, async t => {
    const written = useDatabase({ role, storageWorks: false });
    const files = sentFiles([uploaded(t, "first"), uploaded(t, "second")]);

    const res = await call(handler, request(...files));

    assert.equal(res.statusCode, 500);
    assert.deepEqual(files.filter(f => written.includes(f.filename)), []);
  });
}

test("replacing a lesson's main file removes the stored copy of the old one", async t => {
  const [oldFile, newFile] = [uploaded(t, "old"), uploaded(t, "new")];
  useDatabase({ row: { file_path: oldFile.filename } });
  await saveUploads(oldFile);

  await call(classroom.updateMaterial, { files: { file: [newFile] } });

  assert.equal(await isStored(oldFile.filename), false);
  assert.equal(await isStored(newFile.filename), true);
});

test("editing a lesson without a new file keeps its stored copy", async t => {
  const file = uploaded(t, "lesson");
  useDatabase({ row: { file_path: file.filename } });
  await saveUploads(file);

  await call(classroom.updateMaterial, { body: { title: "New title" } });

  assert.equal(await isStored(file.filename), true);
});

test("deleting a lesson removes the stored copies of its files", async t => {
  const [main, extra] = [uploaded(t, "main"), uploaded(t, "extra")];
  useDatabase({ row: { file_path: main.filename }, attachments: [{ file_path: extra.filename }] });
  await saveUploads([main, extra]);

  const res = await call(classroom.deleteMaterial, {});

  assert.equal(res.statusCode, 200);
  assert.deepEqual([await isStored(main.filename), await isStored(extra.filename)], [false, false]);
});

test("deleting a class resource removes its stored copy", async t => {
  const file = uploaded(t, "resource");
  useDatabase({ row: { file_path: file.filename } });
  await saveUploads(file);

  await call(resources.deleteResource, {});

  assert.equal(await isStored(file.filename), false);
});

test("a lesson opens from its stored copy when the disk has lost the file, whole or in parts", async t => {
  const file = uploaded(t, "0123456789");
  useDatabase({ row: { file_path: file.filename } });
  await saveUploads(file);
  const app = express();
  app.get("/materials/:materialId/file", (req, res) => {
    req.user = { id: USER };
    return classroom.getMaterialFile(req, res);
  });
  const server = app.listen(0);
  await once(server, "listening");
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}/materials/1/file`;

  const whole = await fetch(url);
  assert.equal(whole.status, 200);
  assert.equal(await whole.text(), "0123456789");

  const part = await fetch(url, { headers: { Range: "bytes=2-4" } });    // how the PDF viewer reads
  assert.equal(part.status, 206);
  assert.equal(await part.text(), "234");
});

for (const [who, handler, request] of [
  ["the lesson chat", classroom.materialAI, {
    body: { action: "chat", mode: "assistant", message: "what is on this page", history: [], currentPage: 2, totalPages: 2, lang: "en" },
  }],
  ["the AI professor", lecture.getSlideScript, { params: { materialId: "1", page: "2" }, query: { lang: "en" } }],
]) {
  test(`${who} can read a picture slide when the disk has lost the PDF`, async t => {
    const file = uploaded(t, "the PDF's bytes", ".pdf");
    useDatabase({ row: { file_path: file.filename, text_content: "\f<<PAGE 1>>\fAn introduction with real text on it.\n\n\f<<PAGE 2>>\f" } });
    await saveUploads(file);
    global.fetch = async () => { throw new Error("no document search in this test"); };
    slideReaderGot = null;

    await call(handler, request);

    assert.equal(slideReaderGot, "the PDF's bytes");
  });
}
