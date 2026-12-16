const express = require("express");
const router = express.Router();
const auth = require("../../middleware/auth.middleware");
const { summary, list, one } = require("../../controllers/victoria/study.controller");

// Mounted at /api/topik/study (before Thine's /api/topik router). Signed-in students only.
//   GET /                 how many items each list has
//   GET /:kind            grammar | vocab | idioms — ?q=&page=&pageSize= (+ level=3..6 for vocab, cat= for idioms)
//   GET /:kind/:id        one item ("7", "3-25", "proverb-12")
router.get("/",          auth, summary);
router.get("/:kind",     auth, list);
router.get("/:kind/:id", auth, one);

module.exports = router;
