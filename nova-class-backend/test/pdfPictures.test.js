const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const controllerPath = require.resolve("../controllers/victoria/classroom.controller");
const openaiTextPath = require.resolve("../services/ai/openaiText");
const pdfVisionPath = require.resolve("../services/ai/pdfVision");

test("a PDF made of pictures is read with the pdftoppm named in PDFTOPPM_PATH, not a path that only exists on a Mac", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nova-pdf-"));
  // stands in for pdftoppm: its last argument is the start of the picture names
  const pdftoppm = path.join(dir, "pdftoppm");
  fs.writeFileSync(pdftoppm, '#!/bin/sh\nfor last; do :; done\nprintf picture > "$last-1.png"\n', { mode: 0o755 });
  const pdf = path.join(dir, "scan.pdf");
  fs.writeFileSync(pdf, "not a real PDF, so it has no text of its own");

  const prompts = [];
  const paths = [controllerPath, openaiTextPath, pdfVisionPath];
  const originals = paths.map(id => require.cache[id]);
  const originalPath = process.env.PDFTOPPM_PATH;
  for (const id of paths) delete require.cache[id];
  require.cache[openaiTextPath] = {
    id: openaiTextPath,
    filename: openaiTextPath,
    loaded: true,
    exports: {
      completeText: async request => { prompts.push(JSON.stringify(request)); return { choices: [{ message: { content: "Read the lesson." } }] }; },
      describeImage: async () => "Photosynthesis turns light into sugar.",
    },
  };
  process.env.PDFTOPPM_PATH = pdftoppm;
  t.after(() => {
    if (originalPath === undefined) delete process.env.PDFTOPPM_PATH;
    else process.env.PDFTOPPM_PATH = originalPath;
    paths.forEach((id, i) => {
      if (originals[i]) require.cache[id] = originals[i];
      else delete require.cache[id];
    });
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const res = { json(body) { this.body = body; return this; }, status(code) { this.statusCode = code; return this; } };
  await require(controllerPath).generateInstructions({ body: { title: "Lesson 1", week: "1" }, file: { path: pdf, originalname: "scan.pdf" } }, res);

  assert.equal(res.body.instructions, "Read the lesson.");
  assert.match(prompts.join("\n"), /Photosynthesis turns light into sugar/);
});
