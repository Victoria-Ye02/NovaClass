const http = require("node:http");
const local = require("./local");

// The way in for running a student's program.
//
// "worker": in Docker, CODE_RUNNER_SOCKET names a second process (worker.js) that belongs to another user and was started
//           without the server's settings, so a student's program cannot read the passwords and keys. Nothing is ever run
//           here then: if the worker is missing, the call fails.
// "off":    the public website without that second process. No program is run; step-by-step is explained by the AI instead.
// "local":  a developer's own computer. This server starts the program itself.
const socketPath = process.env.CODE_RUNNER_SOCKET;
const isPublicSite = process.env.NODE_ENV === "production" || Boolean(process.env.RENDER);   // Render always sets RENDER
const mode = socketPath ? "worker" : isPublicSite ? "off" : "local";

const NOT_AVAILABLE = "Running code is not available right now. Please try again in a moment.";
const SWITCHED_OFF = "Running code is switched off on this website for now.";
const WAIT_MS = 60000;   // for its turn (the worker runs one program at a time) and for the run itself

function callWorker(name, args) {
  return new Promise((resolve, reject) => {
    const unavailable = () => reject(new Error(NOT_AVAILABLE));
    const req = http.request({ socketPath, method: "POST", timeout: WAIT_MS }, res => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", d => { text += d; });
      res.on("error", unavailable);
      res.on("end", () => {
        let reply;
        try { reply = JSON.parse(text); } catch { return unavailable(); }
        if (res.statusCode === 200) resolve(reply.result);
        else reject(new Error(reply.error));
      });
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", unavailable);
    req.end(JSON.stringify({ name, args }));
  });
}

function runnerFor(name) {
  if (mode === "local") return local[name];
  if (mode === "worker") return (...args) => callWorker(name, args);
  return async () => { throw new Error(SWITCHED_OFF); };
}

module.exports = { ...Object.fromEntries(Object.keys(local).map(name => [name, runnerFor(name)])), mode };
