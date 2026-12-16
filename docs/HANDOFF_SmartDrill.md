# NovaClass: handoff for a new session (2026-12-03)

The last session ran out of context. In a new Claude Code session, copy everything inside the box below and paste it as your **first message**.

> ⚠️ Don't commit this file. It only exists as a handoff note.

---

```text
You are continuing NovaClass work from the previous session. Please read this whole message first.

## Rules (very important)
- Write replies in Burmese (I'm a Burmese speaker learning Korean). Keep code, paths and commands as they are.
- Never commit `.env` or any secret. Never print API key values.
- Don't touch `kmate/chroma_local/` or `*.bak` files (e.g. `kmate/scripts/llm.py.openai.bak`).
  They were already modified before this work.
- Don't overwrite, revert or delete existing unstaged work. Nothing is committed yet; everything is in the working tree.
- Ask before running `git commit` or `git push`. Never merge PRs.
- Real AI calls (OpenAI/Gemini/ElevenLabs) cost money. Don't run them unless I ask. Tests use mocks.
- Don't type my password. For browser checks, use a fake token plus a mocked API adapter.

## Repository and GitHub
- Local path: /Users/nawvictoriayethan/Desktop/projects/NovaClass
- Branch: `feature/grammar-skill-tabs` (base: `main`)
- Remote `origin`: https://github.com/Victoria-Ye02/NovaClass.git
- Remote `kmate`: https://github.com/theinhtikeaungk24-dot/nova-class-ai.git (Thine's K.MATE repo; don't push there)
- Open PR: https://github.com/Victoria-Ye02/NovaClass/pull/2
- Last commit: 9794164 "Fix class page crashes, guard uploaded files, clear lint, add commit checks"

## Reference project: b-hyoung's captain-teemo (read only, the source of the design and features)
- I like this team project's design and TOPIK features, so we rebuilt them inside NovaClass in our own code and design
  (it has to stay my own one-person project).
- GitHub: https://github.com/b-hyoung/captain-teemo
- Local copy: /Users/nawvictoriayethan/eclipse-workspace/captain-teemo (branch `feature/topik-past-exams-ai-tutor`)
- Stack: TypeScript, Next.js, Fastify, PostgreSQL + Prisma.
  - NovaClass is JS / React + Vite / Express / MySQL, so port ideas and logic only. Don't copy code as-is.
- Never edit, commit or push to that repo. Don't read its `backend/.env`.
- Smart Drill source:
  - Branch `origin/topik-smart-drill` (merged in PR #2 there: f3b3ada "TOPIK smart drills, weakness records and essay coaching")
  - Guide: `docs/topik-smart-drill.md` (commit 8efddfc)
  - Commits: dda8a41 "3-stage smart drill, weak-type records, writing 53-54 coaching", 95a223a "drill without past questions, any range, 1 question per number"
  - Read it with: `git -C /Users/nawvictoriayethan/eclipse-workspace/captain-teemo show origin/topik-smart-drill:docs/topik-smart-drill.md`
- Files ported earlier (frontend/app/topik/…, backend/src/modules/topik/…):
  - writing/ (writing-clinic, chart-clinic, essay-clinic, wongoji, writing-ui) → NovaClass `src/pages/victoria/writing/`
  - writing.service / writing-chart / writing-essay / writing-common → backend `services/topik/writing/`
  - past-exam.service + data/topik/past → backend `services/topik/pastExams.js`
  - mock-exam.tsx → `Exam.jsx` / `examSession.js`
  - grammar/ (study page: 단어·속담·문법) → `study.controller.js` / `GrammarMeaning` / `IdiomNotebook`
  - tutor/ (AI tutor panel) → the K.MATE side
  - question-practice.tsx → `SmartDrill.jsx` / `DrillFlow.jsx`
- Ideas to borrow from it: request validation (schema), the server-side permission rules, and the "check the AI answer, retry once" approach (`askChecked`).

## Stack and how to run it
- Frontend: `nova-class-frontend/` (React 19 + Vite)
  - Test: `npm test` (vitest + jsdom). Running `npx vitest run` directly fails with "document is not defined".
  - Lint: `npm run lint`. Build: `npm run build`.
- Backend: `nova-class-backend/` (Express, CommonJS)
  - Test: `npm test` (`node --test`).
- Dev servers come from `.claude/launch.json`. Start them with preview_start, not Bash:
  - `nova-backend-dev`: port 5002
  - `nova-frontend-dev`: port 5175, `VITE_API_ORIGIN=http://localhost:5002`
  - Port 5174 is a different project (VibeTopik); don't touch it.
- Theme tokens: `--surface`, `--surface-alt`, `--border`, `--text`, `--text-muted`, `--primary`, `--primary-tint`,
  `--success(-soft)`, `--danger(-soft)`, `--warn-soft`, `--warn-ink`, `--shadow`. Dark mode: `html[data-theme=dark]`.
- Browser mock harness:
  1. Go to `/login` first.
  2. Set a fake token in localStorage.
  3. Replace `API.defaults.adapter` via `(await import('/src/services/api.js')).default`.
  4. Navigate with `history.pushState` + `dispatchEvent(new PopStateEvent('popstate'))`.
  - If you skip the /login step, the real backend returns 401 and logs you out.
- Hooks: a Fact-Forcing Gate hook runs before the first Bash/Write/Edit of each file.
  - State the request, what the command does, and the callers/schema, then retry.
  - Send it as its own call, not inside a parallel batch.

## Already done (verified: frontend 479 tests, backend 485 tests, lint 0 errors, build passes)

### 1. Writing Clinic redesign (`nova-class-frontend/src/pages/victoria/writing/`)
- Removed Tailwind; switched to `wc-*` CSS classes on app tokens (`writingClinic.css`).
- `writingUi.jsx` holds the shared pieces: LanguagePicker, Card, Loading, ErrorBox, StageStrip.
- Files: WritingClinicPage, WritingClinic, ChartClinic, EssayClinic, Wongoji, SelectField.
- Checked Q51–54 in light and dark mode.

### 2. Smart Drill, 3 parts (the server's `topik_drill_items` and blind `/check` are unchanged)

**Backend**
- `services/topik/questionTypes.js`: DIFFICULTIES gained an `explain` field. medium = "TOPIK level 3-4".
- `controllers/victoria/kmate.controller.js` (~line 937): the prompt carries the level's `Explanations:` line.
- `services/topik/drill.js`:
  - `MAX_GENERATED_PER_REQUEST = 20`.
  - `variants` and `review` now also return `limit` and `overLimit` (numbers left out because of the cap).
- Tests: `test/drill.test.js` and `test/kmateQuiz.test.js` got assertions for these.

**Frontend** (`nova-class-frontend/src/pages/victoria/`)
- `drillPlan.js` (new) + `drillPlan.test.js`:
  - `MAX_NEW_PER_SET=20`
  - `setsFor(start,end,perNumber)`: splits a range into sets
  - `LEVEL_FOCUS`, `levelAdvice()`: Level 3~4 → reading Q1~38, listening Q1~30, writing Q51~53
- `SmartDrill.jsx`:
  - ① Target level bar at the top (locked while drilling)
  - ② "Practice by question number" card: level-advice warning with a "Use Q1~38" button, and the set-plan line
  - ③ One 약한 부분 card (types / numbers / 기출 past exams / practice + Retake)
  - ④ Level guide card (Master Tip + focus-range chips)
- `DrillFlow.jsx`:
  - Header meta "Level · Q range · Set i of n"
  - Done screen: "다음 세트 시작" (start next set) button
  - The `over-limit` message is separate from the failed-number message
- `drillSession.js`: `withList` keeps `overLimit`.
- `smartDrill.css`: new `sd-levelbar`, `sd-sets`, `sd-group`, `sd-chip-btn`, `sd-flow-meta`, `sd-next-set`, and so on.
- `SmartDrill.test.jsx`: 5 new tests.

## Not done / not verified yet (to do next)
1. **Commit (needs my approval):**
   - The working tree has a lot of changes. Stage only the files that belong to this work.
   - Exclude `.env`, `kmate/chroma_local/`, `*.bak`, `scratchpad/`, `docs/HANDOFF_SmartDrill.md`, the big docs folders and the pptx files.
   - Show me the commit message first, then ask before committing.
2. **Real AI check:** not done. With my approval, run one small Smart Drill set (Level 3~4, Reading Q1~3) to check:
   - the questions really come out at level 3~4
   - the explanations follow the level-3~4 style
3. **Missing test:** the review-stage `overLimit` path in `drill.js` has no dedicated test. Add one.
4. **Signed-in page:** not checked with a real login. I'll log in myself, then check the Smart Drill page.
5. **After pushing:** update the PR #2 description to cover Writing Clinic + Smart Drill. Ask before pushing.
6. **Compare with captain-teemo:** check `docs/topik-smart-drill.md` and see whether anything there is still missing from NovaClass. Show me a list first.

To start, run `git status` and the frontend/backend tests to confirm the state above, then ask me which item to do first.
```

---

## Quick reference

| Item | Value |
|---|---|
| Repo | https://github.com/Victoria-Ye02/NovaClass |
| PR | https://github.com/Victoria-Ye02/NovaClass/pull/2 |
| Branch | `feature/grammar-skill-tabs` → `main` |
| Tests | frontend 479 ✅ · backend 485 ✅ · lint 0 errors · build ✅ |
| Commit | none yet (needs approval) |
