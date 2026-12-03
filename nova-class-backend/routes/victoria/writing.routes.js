const express = require("express");
const router = express.Router();
const auth = require("../../middleware/auth.middleware");
const { listQuestions, image, coach } = require("../../controllers/victoria/writing.controller");

// Mounted at /api/topik/writing. Thine's POST /api/topik/writing/grade (exam.routes.js) is a different path and still
// reaches its own router.
router.get("/questions",            auth, listQuestions);
router.get("/:round/images/:file",  image);                // chart figure for question 53, loaded by <img>
router.post("/:id/coach",           auth, coach);

module.exports = router;
