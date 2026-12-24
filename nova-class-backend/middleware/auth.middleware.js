const jwt = require("jsonwebtoken");
const pool = require("../config/db");

// Records when a user was last active, at most once a minute per user, so the admin page can show who is using the app.
const lastTouch = new Map();
function touchLastSeen(userId) {
  const now = Date.now();
  if (now - (lastTouch.get(userId) || 0) < 60_000) return;
  lastTouch.set(userId, now);
  pool.query("UPDATE users SET last_seen_at = NOW() WHERE id = ?", [userId]).catch(() => {});
}

function verify(req, res, next, token) {
  if (!token) return res.status(401).json({ error: "No token provided" });
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    if (decoded?.id) touchLastSeen(decoded.id);
    next();
  } catch (err) {
    res.status(401).json({ error: "Invalid token" });
  }
}

module.exports = (req, res, next) => {
  const token = req.headers.authorization?.split(" ")[1];
  verify(req, res, next, token);
};

// Same check, but also accepts ?token=... — needed for <iframe>/<img>/<video> src
// requests, which the browser issues without an Authorization header.
module.exports.viaQueryOrHeader = (req, res, next) => {
  const token = req.headers.authorization?.split(" ")[1] || req.query.token;
  verify(req, res, next, token);
};
