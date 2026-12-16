// TOPIK Hub study lists: GET /api/topik/study (counts), /api/topik/study/:kind (search + one page), /:kind/:id (one item).
const { KINDS, LEVELS, CATS, MAX_PAGE_SIZE, listStudy, findStudy, studySummary } = require("../../services/topik/study");

const MAX_QUERY = 100;
const MAX_PAGE = 1000;
const ALLOWED = ["q", "level", "cat", "page", "pageSize"];

const unknownList = res => res.status(404).json({ error: `No such study list. Use one of: ${KINDS.join(", ")}.`, code: "UNKNOWN_LIST" });

// A whole number in [min, max] from a query value, the default when it is missing, or NaN when it is not acceptable.
function whole(value, min, max, fallback) {
  if (value === undefined || value === "") return fallback;
  if (typeof value !== "string" || !/^\d+$/.test(value)) return NaN;
  const n = Number(value);
  return n >= min && n <= max ? n : NaN;
}

/** The list options from the query string, or the reason they are not acceptable. */
function readListQuery(kind, query) {
  const extra = Object.keys(query || {}).filter(key => !ALLOWED.includes(key));
  if (extra.length) return { problem: `Unknown query parameter: ${extra[0]}` };
  const { q = "", level, cat, page, pageSize } = query || {};
  if (typeof q !== "string" || q.length > MAX_QUERY) return { problem: `q must be text up to ${MAX_QUERY} characters` };

  const options = { q, level: null, cat: null };
  options.page = whole(page, 1, MAX_PAGE, 1);
  if (Number.isNaN(options.page)) return { problem: `page must be a whole number from 1 to ${MAX_PAGE}` };
  options.pageSize = whole(pageSize, 1, MAX_PAGE_SIZE, undefined);
  if (Number.isNaN(options.pageSize)) return { problem: `pageSize must be a whole number from 1 to ${MAX_PAGE_SIZE}` };

  if (level !== undefined) {
    if (kind !== "vocab") return { problem: "level only applies to the vocab list" };
    options.level = whole(level, Math.min(...LEVELS), Math.max(...LEVELS), null);
    if (Number.isNaN(options.level)) return { problem: `level must be one of: ${LEVELS.join(", ")}` };
  }
  if (cat !== undefined) {
    if (kind !== "idioms") return { problem: "cat only applies to the idioms list" };
    if (!CATS.includes(cat)) return { problem: `cat must be one of: ${CATS.join(", ")}` };
    options.cat = cat;
  }
  return { options };
}

exports.readListQuery = readListQuery;

exports.summary = (req, res) => {
  res.json(studySummary());
};

exports.list = (req, res) => {
  const { kind } = req.params;
  if (!KINDS.includes(kind)) return unknownList(res);
  const { options, problem } = readListQuery(kind, req.query);
  if (problem) return res.status(400).json({ error: problem, code: "BAD_QUERY" });
  res.json(listStudy(kind, options));
};

exports.one = (req, res) => {
  const { kind, id } = req.params;
  if (!KINDS.includes(kind)) return unknownList(res);
  const item = findStudy(kind, id);
  if (!item) return res.status(404).json({ error: "No such item in this list.", code: "ITEM_NOT_FOUND" });
  res.json(item);
};
