// Exports every stored question from the DB to JSON files, one file per question, plus one combined file per table.
//   node scripts/export_questions.js [outDir]      (default: ../docs/question-export)
// Layout:
//   topik/<domain>/<language>/<difficulty>/q<number>_<id>.json   one Smart Drill question each
//   lecture/material<materialId>_p<page>_<lang>.json              one slide pop-up quiz each
//   topik_question_bank.json, lecture_quizzes.json                 everything in one array
const fs = require("fs");
const path = require("path");
const pool = require("../config/db");

const outDir = path.resolve(process.argv[2] || path.join(__dirname, "../../docs/question-export"));
const write = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
};
const parse = v => (typeof v === "string" ? JSON.parse(v) : v);

async function exportTopik() {
  const [rows] = await pool.query(
    "SELECT id, domain, number, difficulty, language, question_json, times_served, created_at FROM topik_question_bank ORDER BY domain, language, difficulty, number, id");
  const all = [];
  let skipped = 0;
  for (const r of rows) {
    let question;
    try { question = parse(r.question_json); } catch { skipped++; continue; }
    const item = { id: r.id, domain: r.domain, number: r.number, difficulty: r.difficulty || "none", language: r.language,
      times_served: r.times_served, created_at: r.created_at, question };
    write(path.join(outDir, "topik", r.domain, r.language, item.difficulty, `q${r.number}_${r.id}.json`), item);
    all.push(item);
  }
  write(path.join(outDir, "topik_question_bank.json"), all);
  return { count: all.length, skipped };
}

async function exportLecture() {
  const [rows] = await pool.query(
    "SELECT id, material_id, page_no, lang, payload, created_at FROM lecture_quizzes ORDER BY material_id, page_no, lang");
  const all = [];
  let skipped = 0;
  for (const r of rows) {
    let payload;
    try { payload = parse(r.payload); } catch { skipped++; continue; }
    const item = { id: r.id, material_id: r.material_id, page_no: r.page_no, lang: r.lang, created_at: r.created_at, quiz: payload };
    write(path.join(outDir, "lecture", `material${r.material_id}_p${r.page_no}_${r.lang}.json`), item);
    all.push(item);
  }
  write(path.join(outDir, "lecture_quizzes.json"), all);
  return { count: all.length, skipped };
}

(async () => {
  try {
    const topik = await exportTopik();
    const lecture = await exportLecture();
    console.log(`TOPIK questions: ${topik.count} exported, ${topik.skipped} damaged rows skipped`);
    console.log(`Lecture quizzes: ${lecture.count} exported, ${lecture.skipped} damaged rows skipped`);
    console.log(`Written to ${outDir}`);
  } catch (err) {
    console.error("Export failed:", err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
