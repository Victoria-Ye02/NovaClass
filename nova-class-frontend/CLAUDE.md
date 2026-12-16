# NOVA CLASS — AI Education Platform
> **K.MATE**: Korean TOPIK II AI Tutor · Built by Thine Htike Aung + Victoria

---

## 🗺️ Project Overview

NOVA CLASS is a full-stack AI education platform: classrooms (teachers and students, materials, assignments, grades, attendance), plus **K.MATE**, an AI tutor that helps students prepare for the TOPIK II Korean exam. K.MATE includes TOPIK practice quizzes, a mock exam, Writing Clinic, Smart Drill, and a Homework Coach for programming.

### Repository layout (this workspace)

```
NovaClass/
├── nova-class-frontend/   ← React 19 + Vite 8 + Tailwind CSS 4 (this repo's CLAUDE.md)
├── nova-class-backend/    ← Express 5 REST API (CommonJS, MySQL)
├── kmate/, exam/          ← separate work areas (own CLAUDE.md files)
└── README.md, docs/
```

### Architecture

```
React SPA (Vite dev server, port 5173)
     │  axios + JWT (Bearer)            fetch (streaming answers)
     ▼
Express 5 API (nova-class-backend, port 5001 by default)
     ├── MySQL  (DB_HOST / DB_NAME, mysql2 pool)
     ├── External AI services, called over HTTP:
     │     KMATE_AI_URL (default http://localhost:8082), RAG_URL, TOPIK_AI_URL
     ├── Direct provider SDKs: OpenAI, Groq, Google Vision, msedge-tts (Azure TTS)
     └── ElevenLabs (voice agent signed URLs and TTS)
```

> The Python RAG/TOPIK AI service is **not** in this workspace. The backend reads its URL from `KMATE_AI_URL`, `RAG_URL`, and `TOPIK_AI_URL`. Check those values in `nova-class-backend/.env` before running.

---

## 📁 Frontend structure (`nova-class-frontend/`)

```
src/
├── main.jsx, App.jsx        ← entry; App = ThemeProvider > LanguageProvider > BrowserRouter > routes
├── ThemeContext.jsx         ← light / dark theme (nova_theme)
├── LanguageContext.jsx      ← UI language (nova_lang)
├── index.css                ← global tokens, fonts, base reset
├── services/api.js          ← axios instance; attaches Bearer token; handles 401
├── components/
│   ├── Sidebar.jsx          ← fixed left nav, 260px wide (--sidebar-w), can fold; K.MATE chat list
│   ├── PdfLessonViewer.jsx  ← lesson PDF viewer
│   └── Icon.jsx             ← icon wrapper
└── pages/victoria/
    ├── Login.jsx            ← split layout: gradient brand panel left, sign-in card right
    ├── Dashboard.jsx        ← welcome header, stats, AI Today Plan, classes grid, calendar, deadlines
    ├── Classroom.jsx        ← "My Classes": class cards, join-by-code
    ├── ClassDetail.jsx      ← one class: Stream, Classwork, Grades, People, Attendance tabs
    ├── MaterialPreview.jsx  ← material viewer (also used as a modal overlay)
    ├── KMate.jsx            ← K.MATE: TOPIK Tutor chat + voice; switches to Homework Coach
    ├── CodeHomeworkCoach.jsx← programming homework coach (dark theme)
    ├── Exam.jsx             ← TOPIK II mock exam: home → picker → exam → results
    ├── SmartDrill.jsx       ← practice by question number
    ├── GrammarMeaning.jsx, TopikBooster.jsx, TopikQr.jsx
    ├── writing/WritingClinic.jsx
    ├── Settings.jsx         ← profile / preferences
    └── AdminDashboard.jsx   ← admin
```

Styles are per-page CSS files (`dashboard.css`, `kmateChat.css`, `exam.css`, `smartDrill.css`, `writing/writingClinic.css`, `settings.css`, `components/sidebar.css`, `components/mobile-nav.css`) plus inline `style={{}}` objects in several pages. Class prefixes: `db-*` (dashboard/classroom), `nsb-*` (sidebar), `km-*`/`kmate-*` (K.MATE), `ex-*` (exam), `sd-*` (smart drill), `wc-*` (writing clinic).

---

## 🗂️ Backend structure (`nova-class-backend/`)

```
server.js                    ← Express 5 app: CORS, JSON body limit 5mb, route mounts, error handler
config/ controllers/ middleware/ routes/ services/ scripts/ test/ data/ uploads/
routes/victoria/             ← auth, ai, classroom, kmate, progress, multimodal, admin,
                               notification, calendar, writing, study, uploads
routes/thine/exam.routes.js  ← TOPIK exam endpoints (mounted at /api/topik)
services/                    ← access, ai, code, highlights, lecture, materials, topik, notifications.js
scripts/eval/                ← model evaluation harness (benchmark + local eval)
```

---

## 🚀 How to Run Locally

Start order: **backend first** (the frontend calls it), then the frontend.

```bash
# 1. Backend (port 5001 unless PORT is set in .env)
cd nova-class-backend
npm install
npm run dev            # nodemon server.js

# 2. Frontend (Vite, port 5173)
cd nova-class-frontend
npm install
npm run dev
```

Other scripts (frontend): `npm run build`, `npm run lint`, `npm test` (Vitest with jsdom).
Other scripts (backend): `npm test` (Node test runner), `npm run study:export`, `npm run api:check`, `npm run bench`.

The frontend reads `VITE_API_ORIGIN` at build time and defaults to `http://localhost:5001`. Set it to the deployed backend URL for production builds.

---

## 🛣️ Frontend routes

| Path | Page | Access |
|------|------|--------|
| `/login` | Login | public |
| `/` | Dashboard | signed in |
| `/classroom` | Classroom (class list) | signed in |
| `/classroom/:id` | ClassDetail | signed in |
| `/classroom/:id/material/:materialId` | MaterialPreview (overlay when opened from a class) | signed in |
| `/kmate` | K.MATE (TOPIK Tutor / Homework Coach) | signed in |
| `/topik-hub/grammar` | Grammar | signed in |
| `/topik-hub/booster` | TOPIK Booster | signed in |
| `/topik-hub/smart-drill` | Smart Drill | signed in |
| `/topik-hub/writing` | Writing Clinic | signed in |
| `/exam` | TOPIK II Exam | signed in |
| `/topik-qr` | TOPIK QR | signed in |
| `/settings` | Settings | signed in |
| `/admin` | Admin Dashboard | **not protected in App.jsx** — see note |
| `*` | redirects to `/` | — |

> ⚠️ `/admin` is not wrapped in `ProtectedRoute`. Check the page itself, or the backend, before relying on it for access control.

---

## 🌐 Backend API (base `/api`)

Auth header: `Authorization: Bearer <token>` (added by `services/api.js`).

| Mount | Purpose |
|-------|---------|
| `/api/auth` | register, login, Google sign-in |
| `/api/classroom` | classes, materials, assignments, grades, attendance, deadlines |
| `/api/kmate` | `ask`, `ask/stream`, `code-ask`, `code-coach`, run-code (Java, native, SQL), `history`, quiz (`generate`, `followup`, `check`, `weaknesses`, `options`, `strategy`, `explain`), `grammar/explain`, `tts`, `drill/*` |
| `/api/ai` | `voice-signed-url` (ElevenLabs voice agent) |
| `/api/progress` | `summary`, `today-plan` |
| `/api/multimodal` | `analyze` (image, audio, or file) |
| `/api/notifications` | list, unread count, mark read |
| `/api/calendar` | events by month, add, delete |
| `/api/topik` | exam (`exam/fresh`, `exam/submit`), `analytics`, `/api/topik/writing`, `/api/topik/study` |
| `/api/admin` | admin |
| `/uploads` | uploaded files (served with `?token=` for file links) |

---

## 🎨 Frontend design tokens

Defined in `src/index.css` on `:root`, with a `[data-theme]` override for dark mode:

```css
--primary:  #1a73e8        /* brand blue */
--bg:       #f6f8fb
--surface:  #ffffff
--text:     #1d2433
--border:   #e2e7ef
--sidebar-w: 260px         /* set by Sidebar (wide or folded) */
```

Light theme is "Classic blue"; dark is "Midnight". Homework Coach uses its own `--c-*` tokens and a dark panel.

### Fonts (Google Fonts, imported in index.css)
- `Inter`: UI text
- `Noto Sans KR`: Korean
- `Noto Sans Myanmar`: Burmese

### Layout pattern
Pages render `<Sidebar />` next to a `<main>` with `marginLeft: "var(--sidebar-w)"`. Login is the only page without the sidebar.

---

## 🔐 Authentication and session

```
Login → POST /api/auth/login (or /api/auth/google)
      → localStorage: nova_token, nova_name, nova_role, nova_email
      → navigate to "/"

ProtectedRoute → checks localStorage "nova_token"; missing → /login
api.js 401 response (except on /auth/ URLs)
      → clears nova_token, nova_name, nova_role, nova_email → /login
```

Other localStorage keys: `nova_theme`, `nova_lang`, and K.MATE state (`kmate_topik_chats_v1`, `kmate_mode_v1`, `kmate_topik_active_v1`, `kmate_topik_draft_v1`).

> `ProtectedRoute` only checks that a token exists. It does not verify the token with the server.

---

## 🤖 K.MATE

### Modes
- **TOPIK Tutor** (`/kmate`, mode `topik`): streams answers from `POST /api/kmate/ask/stream` (read with `fetch`, because axios cannot stream). Chats are kept in localStorage and listed in the sidebar. Voice calls use the `@elevenlabs/client` SDK.
- **Homework Coach** (mode `code`): `POST /api/kmate/code-ask`. Code-only, with a dark theme.

### Text rendering
Answers use markdown-style `**bold**` and newlines. `KMate.jsx` converts them with `formatText()` before `dangerouslySetInnerHTML`, after stripping HTML tags.

### Quiz format (current)
The quiz API uses **letters** on the wire:
```js
// POST /api/kmate/quiz/check
{ questions, answers: ["A", "C", "B"], language, topic, kind }
```
In the UI, `answers` holds 1-based picks (1 = first option), and `KMate.jsx` maps them to letters before sending (`"ABCD"[n - 1]`).

### Sections
- `grammar`, `vocabulary`, `mixed` (topic picker)
- TOPIK II exam domains: reading, listening, writing (`Exam.jsx`)

---

## 🔑 Environment variables (names only; values live in `.env`, never commit them)

### nova-class-backend `.env`
`PORT`, `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `JWT_SECRET`, `GOOGLE_CLIENT_ID`, `KMATE_AI_URL`, `RAG_URL`, `TOPIK_AI_URL`, `OPENAI_API_KEY`, `GROQ_API_KEY`, `GOOGLE_APPLICATION_CREDENTIALS`, `ELEVENLABS_API_KEY`, `ELEVENLABS_AGENT_ID`, `ELEVENLABS_TTS_MODEL_ID`, `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION`, `AZURE_SPEECH_VOICE`

Template: `nova-class-backend/.env.example`.

### nova-class-frontend `.env`
`VITE_API_ORIGIN`, `VITE_GOOGLE_CLIENT_ID`, `VITE_PUBLIC_BASE`

---

## 📝 Notes for contributors

- Keep page-level styles in the page's own CSS file, with the prefix for that area.
- Use `API` from `services/api.js` for requests. It adds the token and handles expired sessions.
- Use the sidebar width token (`--sidebar-w`), not a hard-coded number.
- Run `npm run lint` and `npm test` before committing. The pre-commit hook runs the frontend lint and tests and the backend tests.

---

## 👥 Team

| Role | Name |
|------|------|
| Lead Developer / Backend | Thine Htike Aung |
| Frontend Developer | Victoria |

**Institution**: 전주비전대학교 (Jeonju Vision University)
**Project**: 혁신지원사업 2026 — D-MIX Contest submission

---

## 💬 Contact / Notes

- Ask Thine for `.env` credentials (never commit them).
- ChromaDB and MySQL live on a remote VPS. The backend needs them to run the RAG features.
- Gemini and other cloud AI keys have usage limits. Check the provider dashboard before a demo.
