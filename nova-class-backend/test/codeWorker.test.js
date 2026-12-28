const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const jwt = require("jsonwebtoken");

const codePath = require.resolve("../services/code");
const controllerPath = require.resolve("../controllers/victoria/kmate.controller");

// services/code reads these settings once, when it is loaded
function loadCode(socketPath, { NODE_ENV = "test", RENDER } = {}) {
  const before = { ...process.env };
  const settings = { CODE_RUNNER_SOCKET: socketPath, NODE_ENV, RENDER };
  delete require.cache[codePath];
  for (const [name, value] of Object.entries(settings)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  try {
    return require(codePath);
  } finally {
    for (const name of Object.keys(settings)) {
      if (before[name] === undefined) delete process.env[name];
      else process.env[name] = before[name];
    }
    delete require.cache[codePath];
  }
}

async function startWorker(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nova-worker-"));
  const socketPath = path.join(dir, "runner.sock");
  const worker = spawn(process.execPath, [require.resolve("../services/code/worker")], {
    env: { PATH: process.env.PATH, CODE_RUNNER_SOCKET: socketPath },
    stdio: ["ignore", "pipe", "inherit"],
  });
  t.after(() => {
    worker.kill("SIGKILL");
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await once(worker.stdout, "data");
  return { worker, socketPath };
}

test("without CODE_RUNNER_SOCKET the runners are called directly", () => {
  const code = loadCode();
  assert.equal(code.runSql, require("../services/code/sqlRunner").runSql);
  assert.equal(code.runNative, require("../services/code/nativeCode").runNative);
});

test("with CODE_RUNNER_SOCKET a student's program is started by the worker, not by the server", async (t) => {
  const { worker, socketPath } = await startWorker(t);
  const r = await loadCode(socketPath).tracePython("import os\nprint(os.getppid())");
  assert.equal(r.steps.at(-1).printed.trim(), String(worker.pid));
});

test("an argument that was left out keeps its default on the way to the worker", async (t) => {
  const { socketPath } = await startWorker(t);
  const r = await loadCode(socketPath).runNative('#include <stdio.h>\nint main() { printf("%d", getchar()); return 0; }', "c", undefined);
  assert.deepEqual({ ok: r.ok, output: r.output }, { ok: true, output: "-1" });   // no keyboard input at all, not the text "null"
});

test("an error thrown by a runner reaches the caller", async (t) => {
  const { socketPath } = await startWorker(t);
  await assert.rejects(loadCode(socketPath).tracePython(""), /No code to trace/);
});

test("the worker runs one program at a time, also after one that failed", async (t) => {
  const { socketPath } = await startWorker(t);
  const code = loadCode(socketPath);
  const program = "import time\nprint(time.time())\ntime.sleep(0.3)\nprint(time.time())";
  const [, ...runs] = await Promise.all([assert.rejects(code.tracePython("")), ...[1, 2, 3].map(() => code.tracePython(program))]);
  const times = runs.map(r => r.steps.at(-1).printed.trim().split("\n").map(Number)).sort((a, b) => a[0] - b[0]);
  assert.equal(times.length, 3);
  for (let i = 1; i < times.length; i++) assert.ok(times[i][0] >= times[i - 1][1], "two programs ran at the same time");
});

test("a program is not started any more when the one who asked has stopped waiting", async (t) => {
  const { socketPath } = await startWorker(t);
  const code = loadCode(socketPath);
  const proof = `${socketPath}.ran`;
  const first = code.tracePython("import time\ntime.sleep(0.5)");
  const req = http.request({ socketPath, method: "POST" }).on("error", () => {});
  req.end(JSON.stringify({ name: "tracePython", args: [`open(${JSON.stringify(proof)}, "w")`] }));
  await new Promise(resolve => setTimeout(resolve, 200));
  req.destroy();
  await first;
  await code.tracePython("print(1)");   // its turn comes after the abandoned one
  assert.equal(fs.existsSync(proof), false);
});

test("when the worker is gone the call fails; the program is never run by the server instead", async (t) => {
  const { worker, socketPath } = await startWorker(t);
  worker.kill("SIGKILL");
  await once(worker, "exit");
  await assert.rejects(loadCode(socketPath).runSql("SELECT 1"), /not available right now/);
});

test("the worker only runs the known runners", async (t) => {
  const { socketPath } = await startWorker(t);
  const status = await new Promise((resolve, reject) => {
    const req = http.request({ socketPath, method: "POST" }, res => { res.resume(); resolve(res.statusCode); });
    req.on("error", reject);
    req.end(JSON.stringify({ name: "constructor", args: ["x"] }));
  });
  assert.equal(status, 404);
});

test("the Homework Coach runs programs through services/code only", async (t) => {
  const calls = [];
  const originalCode = require.cache[codePath];
  const originalController = require.cache[controllerPath];
  const stub = new Proxy({}, { get: (_, name) => async (...args) => { calls.push([name, ...args]); return { ok: true, output: "", error: "" }; } });
  require.cache[codePath] = { id: codePath, filename: codePath, loaded: true, exports: stub };
  delete require.cache[controllerPath];
  t.after(() => {
    for (const [id, original] of [[codePath, originalCode], [controllerPath, originalController]]) {
      if (original) require.cache[id] = original;
      else delete require.cache[id];
    }
  });
  const controller = require(controllerPath);
  const res = { json() {}, status() { return this; } };
  await controller.runJavaCode({ body: { code: "J" } }, res);
  await controller.runNativeCode({ body: { code: "C", language: "c" } }, res);
  await controller.runSqlCode({ body: { code: "S" } }, res);
  assert.deepEqual(calls.map(c => c.slice(0, 2)), [["runJava", "J"], ["runNative", "C"], ["runSql", "S"]]);
});

test("the public website never runs a program without the worker, whichever setting tells it that it is public", async () => {
  for (const settings of [{ NODE_ENV: "production" }, { RENDER: "true" }]) {
    const code = loadCode(undefined, settings);
    for (const name of Object.keys(require("../services/code/local"))) {
      await assert.rejects(async () => code[name]("print(1)", "c"), /switched off/, `${name} with ${JSON.stringify(settings)}`);
    }
  }
});

test("the public website runs programs through the worker as soon as there is one", async (t) => {
  const { worker, socketPath } = await startWorker(t);
  const code = loadCode(socketPath, { NODE_ENV: "production", RENDER: "true" });
  const r = await code.tracePython("import os\nprint(os.getppid())");
  assert.equal(r.steps.at(-1).printed.trim(), String(worker.pid));
});

test("started the way the public website starts it, the API says that running code is off and refuses to do it", async (t) => {
  const port = await new Promise(resolve => {
    const probe = net.createServer().listen(0, "127.0.0.1", () => { const { port } = probe.address(); probe.close(() => resolve(port)); });
  });
  const proof = path.join(os.tmpdir(), `nova-ran-${port}`);
  const server = spawn(process.execPath, ["server.js"], {
    cwd: path.join(__dirname, ".."),
    env: { ...process.env, CODE_RUNNER_SOCKET: "", NODE_ENV: "production", RENDER: "true", PORT: String(port), DB_HOST: "127.0.0.1", DB_PORT: "1", JWT_SECRET: "test-only", OPENAI_API_KEY: "x", GROQ_API_KEY: "x" },
    stdio: ["ignore", "pipe", "ignore"],
  });
  t.after(() => { server.kill("SIGKILL"); fs.rmSync(proof, { force: true }); });
  for await (const text of server.stdout) if (/Server running/.test(text)) break;

  const front = await (await fetch(`http://127.0.0.1:${port}/`)).json();
  assert.equal(front.codeRunner, "off");

  const res = await fetch(`http://127.0.0.1:${port}/api/kmate/run-native`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${jwt.sign({ id: 1, role: "student" }, "test-only")}` },
    body: JSON.stringify({ language: "c", code: `#include <stdio.h>\nint main() { fclose(fopen("${proof}", "w")); return 0; }` }),
  });
  assert.match((await res.json()).error, /switched off/);
  assert.equal(fs.existsSync(proof), false, "the program was run");
});
