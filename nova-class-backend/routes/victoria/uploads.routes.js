const express = require("express");
const auth = require("../../middleware/auth.middleware");
const { checkUploadAccess } = require("../../services/access/uploadAccess");
const { localPath } = require("../../services/files/fileStore");

function bareFileName(requestPath) {
  try {
    const name = decodeURIComponent(requestPath.slice(1));
    return name && !/[/\\]/.test(name) ? name : null;
  } catch {
    return null;
  }
}

async function requireUploadAccess(req, res, next) {
  const fileName = bareFileName(req.path);
  if (!fileName) return res.status(404).json({ error: "File not found" });

  try {
    const access = await checkUploadAccess(fileName, req.user.id);
    if (access === "unknown") return res.status(404).json({ error: "File not found" });
    if (access === "forbidden") return res.status(403).json({ error: "You cannot open this file" });
    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not open this file" });
  }
}

// A restart can leave the disk empty: bring the file back before express.static looks for it.
const restoreInto = uploadsDir => async (req, res, next) => {
  try {
    await localPath(bareFileName(req.path), uploadsDir);
    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not open this file" });
  }
};

// Browsers load <a>, <img> and <object> files without an Authorization header,
// so the token can also come from ?token=.
module.exports = function createUploadsRouter(uploadsDir) {
  const router = express.Router();
  router.use(auth.viaQueryOrHeader, requireUploadAccess, restoreInto(uploadsDir), express.static(uploadsDir, { index: false }));
  return router;
};
