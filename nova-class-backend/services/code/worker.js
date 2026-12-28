const fs = require("node:fs");
const http = require("node:http");
const runners = require("./local");

// Runs students' programs in a process of its own; services/code (index.js) sends them here. docker-entrypoint.sh starts
// this as the user "student" with an empty environment. It must never be given the server's settings.
const socketPath = process.env.CODE_RUNNER_SOCKET;

// One program at a time. On a small server several at once are all too slow for their time limits, even correct ones,
// and together they can use up its memory.
let lastInLine = Promise.resolve();
function inTurn(job) {
  const turn = lastInLine.then(job);
  lastInLine = turn.catch(() => {});
  return turn;
}

const server = http.createServer(async (req, res) => {
  const answer = (status, body) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };
  try {
    let text = "";
    req.setEncoding("utf8");
    for await (const chunk of req) text += chunk;
    const { name, args } = JSON.parse(text);
    if (!Object.hasOwn(runners, name)) return answer(404, { error: "Unknown runner" });
    const result = await inTurn(() => {
      if (res.destroyed) return undefined;   // the server has stopped waiting for this one
      // JSON has no "undefined": an argument that was left out arrives as null, and must fall back to its default again
      return runners[name](...args.map(a => a ?? undefined));
    });
    answer(200, { result });
  } catch (err) {
    answer(500, { error: err.message });
  }
});

fs.rmSync(socketPath, { force: true });   // left behind when an earlier worker was killed
server.listen(socketPath, () => {
  fs.chmodSync(socketPath, 0o666);        // the server is another user and has to be able to connect
  console.log("Code runner ready");
});
