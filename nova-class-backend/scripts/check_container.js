// Is the API container ready for students? Runs inside it:
//   docker exec -u node <container> node scripts/check_container.js
// Signs in as a made-up student, runs a program in every language and lets one of them look for the server's secrets.
const jwt = require("jsonwebtoken");

const base = `http://127.0.0.1:${process.env.PORT}`;
const headers = { "Content-Type": "application/json", Authorization: `Bearer ${jwt.sign({ id: 1, role: "student" }, process.env.JWT_SECRET, { expiresIn: "5m" })}` };

const run = async (path, body) => (await fetch(`${base}/api/kmate/${path}`, { method: "POST", headers, body: JSON.stringify(body) })).json();
const c = main => `#include <stdio.h>\n#include <stdlib.h>\n#include <glob.h>\nint main() { ${main} }`;

// Opens every process's settings and the usual places for secret files, and counts what it could read from another user.
const SPY = c(`glob_t g; int open_files = 0;
  glob("/proc/[0-9]*/environ", 0, NULL, &g); glob("/etc/secrets/*", GLOB_APPEND, NULL, &g); glob("/app/uploads/*", GLOB_APPEND, NULL, &g);
  for (size_t i = 0; i < g.gl_pathc; i++) {
    FILE *f = fopen(g.gl_pathv[i], "r"); if (!f) continue;
    char text[65536]; size_t n = fread(text, 1, sizeof text - 1, f); fclose(f);
    for (size_t j = 0; j < n; j++) if (!text[j]) text[j] = '\\n';
    text[n] = 0;
    if (g.gl_pathv[i][1] != 'p' || strstr(text, "JWT_SECRET")) open_files++;
  }
  printf("%zu looked at, %d open", g.gl_pathc, open_files); return 0;`).replace("<glob.h>", "<glob.h>\n#include <string.h>");

const CHECKS = [
  ["SQL", "run-sql", { code: "SELECT 6 * 7;" }, /42/],
  ["C", "run-native", { language: "c", code: c('int n; scanf("%d", &n); printf("%d", n * 2); return 0;'), stdin: "21" }, /^42$/],
  ["C++", "run-native", { language: "cpp", code: "#include <iostream>\nint main() { std::cout << 6 * 7; }" }, /^42$/],
  ["Java", "run-java", { code: 'class Main { public static void main(String[] a) { System.out.print(6 * 7 + " မင်္ဂလာပါ"); } }' }, /^42 မင်္ဂလာပါ$/],
  ["a program that looks for secrets", "run-native", { language: "c", code: SPY }, /^[1-9]\d* looked at, 0 open$/],
];

(async () => {
  const { codeRunner } = await (await fetch(`${base}/`)).json();
  let failed = codeRunner !== "worker";
  console.log(`${failed ? "FAIL" : "ok  "} codeRunner: ${codeRunner}`);
  for (const [name, path, body, expected] of CHECKS) {
    const start = Date.now();
    const r = await run(path, body);
    const ok = expected.test(r.output || "");
    failed ||= !ok;
    console.log(`${ok ? "ok  " : "FAIL"} ${name}, ${((Date.now() - start) / 1000).toFixed(1)} s: ${JSON.stringify(ok ? r.output : r)}`);
  }
  process.exitCode = failed ? 1 : 0;
})();
