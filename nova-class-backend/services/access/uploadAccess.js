const pool = require("../../config/db");

// Every table that stores an uploaded file name. owner_id is NULL for files the
// whole class may read, and the uploader's id for files only they and the
// teacher may read. A new upload column must be added here or its files are 404.
const FILE_LOOKUPS = [
  "SELECT class_id, NULL AS owner_id FROM materials WHERE file_path = ?",
  `SELECT m.class_id, NULL AS owner_id FROM material_files f
     JOIN materials m ON m.id = f.material_id WHERE f.file_path = ?`,
  `SELECT a.class_id, NULL AS owner_id FROM assignment_files f
     JOIN assignments a ON a.id = f.assignment_id WHERE f.file_path = ?`,
  "SELECT class_id, NULL AS owner_id FROM class_posts WHERE image_path = ?",
  "SELECT class_id, NULL AS owner_id FROM resources WHERE file_path = ?",
  `SELECT a.class_id, s.student_id AS owner_id FROM submissions s
     JOIN assignments a ON a.id = s.assignment_id WHERE s.file_path = ?`,
  `SELECT a.class_id, s.student_id AS owner_id FROM submission_files f
     JOIN submissions s ON s.id = f.submission_id
     JOIN assignments a ON a.id = s.assignment_id WHERE f.file_path = ?`,
  "SELECT class_id, student_id AS owner_id FROM leave_requests WHERE attachment_path = ?",
];

async function isClassTeacher(classId, userId) {
  const [[classroom]] = await pool.query("SELECT teacher_id FROM classes WHERE id = ?", [classId]);
  return Boolean(classroom) && Number(classroom.teacher_id) === Number(userId);
}

async function isClassMember(classId, userId) {
  const [members] = await pool.query(
    "SELECT user_id FROM class_members WHERE class_id = ? AND user_id = ? LIMIT 1",
    [classId, userId]
  );
  return members.length > 0;
}

// A database that has not created a table yet cannot hold a record in it.
async function findRecords(sql, fileName) {
  try {
    const [rows] = await pool.query(sql, [fileName]);
    return rows;
  } catch (err) {
    if (err.code === "ER_NO_SUCH_TABLE") return [];
    throw err;
  }
}

async function findAllRecords(fileName) {
  return (await Promise.all(FILE_LOOKUPS.map(sql => findRecords(sql, fileName)))).flat();
}

// Several lessons can share one file, so it may only be deleted for good when this is false.
async function isUploadInUse(fileName) {
  return (await findAllRecords(fileName)).length > 0;
}

// Returns "allowed", "forbidden" or "unknown" (no table has this file).
async function checkUploadAccess(fileName, userId) {
  const records = await findAllRecords(fileName);
  if (records.length === 0) return "unknown";

  for (const { class_id: classId, owner_id: ownerId } of records) {
    if (ownerId !== null && Number(ownerId) === Number(userId)) return "allowed";
    if (await isClassTeacher(classId, userId)) return "allowed";
    if (ownerId === null && await isClassMember(classId, userId)) return "allowed";
  }
  return "forbidden";
}

module.exports = { checkUploadAccess, isUploadInUse };
