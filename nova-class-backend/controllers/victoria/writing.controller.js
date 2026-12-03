// 쓰기 클리닉 (TOPIK II writing 51–54): question list, chart figures, and one AI coaching step per request.
const { listWritingQuestions, readWritingImage, coachWriting } = require("../../services/topik/writing");
const { TutorError } = require("../../services/topik/writing/coachAi");

// Relative to the API base, so the client prefixes its own API origin (see services/api.js).
const IMAGE_BASE = "/topik/writing";

const STAGES = ["chart_read", "hint", "grammar", "grade", "questions", "ideas", "expressions", "feedback"];
const LANGUAGES = ["ko", "en", "my"];
const LIMITS = { answer: 200, essay: 2000, notes: 1500 };

const isText = (value, max) => value === undefined || (typeof value === "string" && value.length <= max);

/** The coaching request, or the reason it is not acceptable. */
function readCoachBody(body) {
  const { stage, language, answers, essay, notes, ...extra } = body || {};
  if (Object.keys(extra).length) return { problem: `Unknown field: ${Object.keys(extra)[0]}` };
  if (!STAGES.includes(stage)) return { problem: `stage must be one of: ${STAGES.join(", ")}` };
  if (language !== undefined && !LANGUAGES.includes(language)) return { problem: "language must be ko, en or my" };
  if (answers !== undefined) {
    if (!answers || typeof answers !== "object" || Array.isArray(answers)) return { problem: "answers must be an object" };
    const { a, b, ...rest } = answers;
    if (Object.keys(rest).length || !isText(a, LIMITS.answer) || !isText(b, LIMITS.answer)) {
      return { problem: `answers.a and answers.b must be text up to ${LIMITS.answer} characters` };
    }
  }
  if (!isText(essay, LIMITS.essay)) return { problem: `essay must be text up to ${LIMITS.essay} characters` };
  if (!isText(notes, LIMITS.notes)) return { problem: `notes must be text up to ${LIMITS.notes} characters` };
  return { request: { stage, language, answers, essay, notes } };
}

exports.listQuestions = (req, res) => {
  const items = listWritingQuestions(IMAGE_BASE);
  res.json({ items, total: items.length });
};

exports.image = (req, res) => {
  const round = Number(req.params.round);
  const image = Number.isInteger(round) && round > 0 ? readWritingImage(round, String(req.params.file)) : null;
  if (!image) return res.status(404).json({ error: "No such figure.", code: "IMAGE_NOT_FOUND" });
  res.set("Cache-Control", "public, max-age=86400").type("png").send(image);
};

exports.coach = async (req, res) => {
  const id = String(req.params.id || "");
  if (!id || id.length > 40) return res.status(400).json({ error: "Invalid question id", code: "BAD_REQUEST" });
  const { request, problem } = readCoachBody(req.body);
  if (problem) return res.status(400).json({ error: problem, code: "BAD_REQUEST" });
  try {
    res.json(await coachWriting(id, request));
  } catch (error) {
    if (error instanceof TutorError) return res.status(error.statusCode).json({ error: error.message, code: error.code });
    console.error("writing coach failed:", error);
    res.status(500).json({ error: "AI 코치가 응답하지 못했습니다. 다시 시도해 주세요.", code: "INTERNAL" });
  }
};

exports.readCoachBody = readCoachBody;
