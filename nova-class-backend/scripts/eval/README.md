# NovaClass evaluation scripts

Standalone tools for the professor evaluation. Nothing here is mounted in the app (`server.js` does not load it).

| Script | What it does | Costs money? |
| --- | --- | --- |
| `api_check.js` | Health and endpoint check of a running backend: auth guards, Grammar & Vocab, Writing Clinic, Smart Drill, progress | No — never calls an AI model |
| `benchmark.js` | 15 cases (7 coding, 8 TOPIK) against several model configs: pass/fail, latency (ms), tokens, optional cost | Only with `--live` |

Reports go to `scripts/eval/reports/` as JSON + Markdown (that folder is git-ignored).

## 1. API check

Start the backend first (for example `PORT=5002 npm run dev`), then in `nova-class-backend/`:

```bash
API_BASE=http://localhost:5002 npm run api:check
```

That runs the unauthenticated checks (health, every protected route refuses a missing or forged token, a wrong password is refused).
For the signed-in checks give a token, or let it sign in once:

```bash
API_BASE=http://localhost:5002 NOVA_EMAIL=<your id> NOVA_PASSWORD=<your password> npm run api:check
```

Exit code 1 means at least one check failed; skipped checks do not fail the run.

## 2. Benchmark

```bash
npm run bench -- --mock                      # no network, no cost: checks the pipeline and the report format
npm run bench -- --live --configs cloud-fast --cases C1,T1      # a small real run first
npm run bench -- --live --runs 3             # every available config, 3 runs per case
```

Configs (`configs.json`):

| id | model | tier | needs |
| --- | --- | --- | --- |
| `cloud-fast` | OpenAI gpt-4o-mini | fast | `OPENAI_API_KEY` |
| `cloud-strong` | OpenAI gpt-4o | reasoning | `OPENAI_API_KEY` |
| `cloud-claude` | `ANTHROPIC_MODEL` (app default) | reasoning | `ANTHROPIC_API_KEY` |
| `local` | `LOCAL_LLM_MODEL` (default `qwen2.5:7b`) at `LOCAL_LLM_BASE_URL` (default Ollama, `http://127.0.0.1:11434/v1`) | fast | a running local server |

A config whose key or local server is missing is listed as **skipped**. A full live run is 15 cases × configs × runs requests
(15 × 4 × 1 = 60); each answer is capped at 400 tokens. Fill `pricePer1M` in `configs.json` from the provider's price page to get a cost column.

Each case is scored with deterministic checks (`score.js`): multiple-choice answer, required words, no pasted solution for the
coding coach, Burmese/Korean script, length. Edit `cases.json` to add or change cases.

## Tests

`test/evalScore.test.js`, `test/evalBenchmark.test.js` and `test/evalApiCheck.test.js` run with `npm test` and make no network calls.
