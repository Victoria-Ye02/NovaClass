import { useState, useRef, useEffect, useLayoutEffect } from "react";
import { useLang } from "../../LanguageContext";
import API from "../../services/api";
import { attachmentKind, isReadableCodeFile } from "./codeHomeworkAttachment";
import { s, apiErrorMessage, loadSessions, saveSessions, newId, readKey, writeKey, patchStoredSession, COACH_PATCHED } from "./coachShared";
import Sidebar from "../../components/Sidebar";
import CoachAssistantPanel from "./CoachAssistantPanel";
import CoachNotebook from "./CoachNotebook";
import { runCode, restartRuntimes, detectLanguage, canRun, askProgramInput, LANGUAGE_NAMES } from "./codeRunner";

function newCell(code = "") {
  return { id: newId(), code, result: null };
}

// The chat that was open, so coming back to the page (from another page, or after a reload)
// shows it again instead of an empty one.
const ACTIVE_KEY = "kmate_coach_active_v1";

// What a finished "start" does to a saved chat; used when the answer arrives after the page
// was left (or another chat was opened), so it still lands in the chat it was asked in.
function startedSession(saved, { fullHomework, data, asNew, guide }) {
  let next = { ...saved, homework: fullHomework, lesson: data.lesson, coach: data.coach, chat: [...(saved.chat || []), guide] };
  if (asNew) {
    const earlier = saved.problems || [];
    next = {
      ...next,
      problems: [...earlier, { id: newId(), homework: saved.homework, lesson: saved.lesson, coach: saved.coach, history: saved.history || [], trace: saved.trace || null, review: null, solved: Boolean(saved.solved) }],
      solved: false, history: [], trace: null, wrongStreak: 0,
      cells: [...(saved.cells || []).filter(cl => cl.code.trim() || cl.result).map(cl => (cl.old ? cl : { ...cl, old: true, problemNo: earlier.length + 1, verdict: null })), newCell()],
    };
  }
  return next;
}

function mergeCells(group, extra) {
  if (group.length === 1) return { ...group[0], ...extra };
  const code = group.map(c => c.code).filter(c => c.trim()).join("\n\n");
  const ran = [...group].reverse().find(c => c.result);
  return { ...newCell(code), ...extra, ...(ran ? { result: ran.result } : {}) };
}

// Every problem has ONE code card: the newest problem's cell (no `old`), and one `old` cell per
// earlier problem (`problemNo`), shown when that problem's page is open. Chats saved when the
// notebook had several cells per problem are merged. Old cells without a number belong to the
// most recent earlier problem.
function oneCellPerProblem(cells, earlierCount) {
  const out = [];
  for (let no = 1; no <= earlierCount; no++) {
    const group = cells.filter(c => c.old && (c.problemNo || earlierCount) === no);
    if (group.length) out.push(mergeCells(group, { old: true, problemNo: no }));
  }
  const current = cells.filter(c => !c.old);
  out.push(current.length ? mergeCells(current, {}) : newCell());
  return out;
}

// Colab-style coach: a notebook of code cells on the left (write, run, see the
// output) and Professor Nova on the right (concept tabs + chat). The homework
// is entered as the first chat message.
export default function CodeHomeworkCoach({ header }) {
  const { lang: uiLang, t } = useLang();
  const [homework, setHomework] = useState("");
  const [attachment, setAttachment] = useState(null);
  const [cells, setCells] = useState(() => [newCell()]);
  // Bumped to put the cursor back in the code card (after a run, a new problem, a file).
  const [focusRequest, setFocusRequest] = useState(0);
  const refocus = () => setFocusRequest(n => n + 1);
  // The problem page open in the coach panel (null = the newest); the code card follows it.
  const [viewProblem, setViewProblem] = useState(null);
  const [runningId, setRunningId] = useState("");
  const [loadingPython, setLoadingPython] = useState(false);
  const [lesson, setLesson] = useState(null);
  const [coach, setCoach] = useState(null);
  const [history, setHistory] = useState([]);
  // Earlier problems of this chat (oldest first). The one being worked on is the loose
  // homework/lesson/coach/history above; a new problem moves it here, never discards it.
  const [problems, setProblems] = useState([]);
  const [checkingId, setCheckingId] = useState("");
  const [wrongStreak, setWrongStreak] = useState(0);
  // The newest problem was judged correct by its last check (earlier problems keep their own `solved`).
  // A solved problem gets no more hints; a later wrong check clears it.
  const [solved, setSolved] = useState(false);
  const [trace, setTrace] = useState(null);
  const [review, setReview] = useState(null);
  const [chat, setChat] = useState([]);
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState("");
  // Asks the panel to show a result that is not for the newest problem (a visualization of an earlier one).
  const [reveal, setReveal] = useState(null);
  const [loading, setLoading] = useState("");
  const [error, setError] = useState("");
  const [sessions, setSessions] = useState(loadSessions);
  const [activeId, setActiveId] = useState(newId);
  const dirtyRef = useRef(false);
  const mountedRef = useRef(true);
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;

  // Cells written for an earlier problem (`old`) stay visible but are never sent to the coach.
  const currentCell = cells.find(cell => !cell.old) || cells[cells.length - 1];
  const allCode = currentCell?.old ? "" : (currentCell?.code || "");

  // The language follows what is asked and what is written: each cell's own code
  // wins, then the language the coach read from the homework, then Python.
  const fallbackLanguage = lesson?.language || detectLanguage(homework) || "python";
  const languageFor = code => detectLanguage(code) || fallbackLanguage;
  const notebookLanguage = languageFor(allCode);

  async function execute(cell) {
    const language = languageFor(cell.code);
    if (!canRun(language)) {
      return { ok: false, unsupported: true, output: "", error: t("coachRunUnsupported").replace("{lang}", LANGUAGE_NAMES[language] || language) };
    }
    return runCode(language, cell.code, { onLoading: setLoadingPython });
  }
  const busy = Boolean(loading) || asking || Boolean(runningId);

  function buildEntry() {
    const firstQuestion = chat.find(m => m.role === "user")?.text || homework || cells.find(cl => cl.code.trim())?.code.trim().split("\n")[0] || "…";
    const title = firstQuestion.replace(/\s+/g, " ").slice(0, 48);
    return { id: activeId, title, updatedAt: Date.now(), homework, cells, wrongStreak, solved, lesson, coach, history, problems, trace, chat };
  }

  function upsertSession(entry) {
    setSessions(prev => {
      const next = [entry, ...prev.filter(x => x.id !== entry.id)];
      saveSessions(next);
      return next;
    });
  }

  // Saved after each coach response or code run (not on every keystroke), and
  // again when the student leaves the chat, so unsent code isn't lost.
  useEffect(() => {
    if (!dirtyRef.current) return;
    dirtyRef.current = false;
    upsertSession(buildEntry());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson, coach, trace, history, problems, chat, cells]);

  const hasContent = () => Boolean(lesson || chat.length || cells.some(cl => cl.code.trim()));
  function leaveCurrentChat() {
    if (hasContent()) upsertSession(buildEntry());
  }

  // Coming back to the page reopens the chat that was open (before the first paint, no flash).
  useLayoutEffect(() => {
    const last = readKey(ACTIVE_KEY);
    const found = last && sessions.find(x => x.id === last);
    if (found) applySession(found);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { writeKey(ACTIVE_KEY, activeId); }, [activeId]);

  // Leaving the page (another page, reload, closing the tab) saves the chat as it is, typed code
  // included, even if nothing was run or asked since the last save.
  const saveNowRef = useRef(() => {});
  saveNowRef.current = () => {
    if (!hasContent()) return;
    const entry = buildEntry();
    saveSessions([entry, ...loadSessions().filter(x => x.id !== entry.id)]);
  };
  useEffect(() => {
    mountedRef.current = true;
    const onUnload = () => saveNowRef.current();
    window.addEventListener("beforeunload", onUnload);
    return () => {
      mountedRef.current = false;
      window.removeEventListener("beforeunload", onUnload);
      saveNowRef.current();
    };
  }, []);

  // An answer for this chat that arrived while the page was closed is shown when it lands.
  useEffect(() => {
    const onPatched = event => {
      if (event.detail !== activeIdRef.current) return;
      const found = loadSessions().find(x => x.id === event.detail);
      setSessions(loadSessions());
      if (found) applySession(found);
    };
    window.addEventListener(COACH_PATCHED, onPatched);
    return () => window.removeEventListener(COACH_PATCHED, onPatched);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // True when an answer belongs to a chat that is no longer on screen (page left, or another chat opened).
  const awayFrom = id => !mountedRef.current || activeIdRef.current !== id;
  function patchSession(id, change) {
    if (!mountedRef.current) { patchStoredSession(id, change); return; }
    setSessions(prev => {
      const next = prev.map(x => (x.id === id ? change(x) : x));
      saveSessions(next);
      return next;
    });
  }

  function resetChat() {
    setActiveId(newId());
    setHomework("");
    setAttachment(null);
    setCells([newCell()]);
    setLesson(null);
    setCoach(null);
    setHistory([]);
    setProblems([]);
    setReview(null);
    setTrace(null);
    setChat([]);
    setWrongStreak(0);
    setSolved(false);
    setAskError("");
    setError("");
    restartRuntimes();
  }

  function newChat() {
    leaveCurrentChat();
    resetChat();
  }

  function openSession(session) {
    if (session.id === activeId) return;
    leaveCurrentChat();
    restartRuntimes();
    applySession(session);
  }

  function applySession(session) {
    setActiveId(session.id);
    setHomework(session.homework || "");
    setAttachment(null);
    setCells(oneCellPerProblem(session.cells?.length ? session.cells : [newCell(session.code || "")], (session.problems || []).length));
    setWrongStreak(session.wrongStreak || 0);
    setSolved(Boolean(session.solved));
    setLesson(session.lesson || null);
    setCoach(session.coach || null);
    setHistory(session.history || []);
    setProblems(session.problems || []);
    setReview(null);
    setTrace(session.trace || null);
    setChat(session.chat || []);
    setAskError("");
    setError("");
  }

  function deleteSession(id) {
    setSessions(prev => {
      const next = prev.filter(x => x.id !== id);
      saveSessions(next);
      return next;
    });
    if (id === activeId) resetChat();
  }

  // ---- notebook ----------------------------------------------------------
  function changeCode(id, code) {
    // a verdict belongs to the code that produced it, so editing clears it
    setCells(prev => (prev.some(cell => cell.id === id)
      ? prev.map(cell => (cell.id === id ? { ...cell, code, verdict: null } : cell))
      : [...prev, { ...shownCell, code }]));                  // an earlier problem that had no code yet
  }

  // Judges the notebook right after a run: right or wrong, where, why, and a
  // hint. Needs a homework to judge against; without one the run just shows output.
  // A cell is judged on its own code only, against the problem it was written for (an earlier problem's
  // cell against that problem). Cells are independent: nothing above it is added.
  function scopeOf(cell) {
    if (!cell.old) return { homework, code: cell.code, current: true };
    // cells marked before problem numbers were stored belong to the most recent earlier problem
    const earlier = problems[(cell.problemNo || problems.length) - 1];
    if (!earlier?.homework) return null;
    return { homework: earlier.homework, code: cell.code, current: false, index: (cell.problemNo || problems.length) - 1 };
  }

  async function checkRun(cellId, scope, run) {
    if (!scope || !scope.homework || !scope.code.trim()) return;
    setCheckingId(cellId);
    try {
      // every wrong run in a row earns a more specific hint (levels 1 to 3)
      const { data } = await callCoach({ homework: scope.homework, code: scope.code, action: "check", run, attempt: scope.current ? wrongStreak + 1 : 1 });
      dirtyRef.current = true;
      const right = Boolean(data.check?.isCorrect);
      if (scope.current) { setWrongStreak(right ? 0 : wrongStreak + 1); setSolved(right); }
      else setProblems(prev => prev.map((pr, i) => (i === scope.index ? { ...pr, solved: right } : pr)));
      setCells(prev => prev.map(c => (c.id === cellId ? { ...c, verdict: data.check } : c)));
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setCheckingId("");
    }
  }

  const runSummary = result => ({ output: result.output, error: result.error, timedOut: Boolean(result.timedOut), notRun: Boolean(result.unsupported) });

  async function runCell(id) {
    const cell = cells.find(c => c.id === id);
    if (!cell || busy) return;
    if (!cell.code.trim()) return;
    setError("");
    setRunningId(id);
    const result = await execute(cell);
    dirtyRef.current = true;
    // One card per problem: the output shows under it and the cursor goes back into the code.
    // `ranCode`: an error mark is only shown while the code is still what produced it
    setCells(prev => prev.map(c => (c.id === id ? { ...c, result: { ...result, ranCode: cell.code }, verdict: null } : c)));
    setRunningId("");
    refocus();
    await checkRun(id, scopeOf(cell), runSummary(result));
  }

  function restartRuntime() {
    restartRuntimes();
    setCells(prev => prev.map(c => ({ ...c, result: null })));
  }

  // ---- attachments (homework photo / PDF / source file) -------------------
  async function selectAttachment(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setAskError("Choose a file smaller than 10 MB.");
      return;
    }
    const kind = attachmentKind(file);
    if (isReadableCodeFile(file)) {
      const source = await file.text();
      // a code file goes into the one code card (after what is already there)
      setCells(prev => prev.map(c => (c.old ? c : { ...c, code: c.code.trim() ? `${c.code.replace(/\s+$/, "")}\n\n${source}` : source, verdict: null })));
      refocus();
      setAttachment({ file, kind, context: `Source file (${file.name}):\n${source.slice(0, 12000)}` });
    } else {
      setAttachment({ file, kind, context: "" });
    }
    setAskError("");
  }

  async function attachmentContext(att) {
    if (!att) return "";
    if (att.context) return att.context;
    const form = new FormData();
    form.append("file", att.file);
    form.append("question", "Extract only the coding homework requirements, code snippets, error messages, and programming concepts. Do not solve the homework or provide a complete answer.");
    const { data } = await API.post("/multimodal/analyze", form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return `Attachment (${att.file.name}):\n${data.answer || "No readable coding context found."}`;
  }

  // ---- chat --------------------------------------------------------------
  function callCoach(body) {
    return API.post("/kmate/code-coach", { ...body, language: uiLang });
  }

  async function startHomework(text, { asNew = false } = {}) {
    setAsking(true);
    setAskError("");
    let fullHomework;
    try {
      const fileContext = await attachmentContext(attachment);
      fullHomework = [text, fileContext].filter(Boolean).join("\n\n");
    } catch (err) {
      setAskError(apiErrorMessage(err));
      setAsking(false);
      return false;
    }
    const userMessage = { id: newId(), role: "user", text: text || attachment?.file.name || "" };
    const sentAttachment = attachment;
    const sentId = activeId;
    setChat(prev => [...prev, userMessage]);
    setAttachment(null);
    try {
      // A new problem starts clean: the notebook still holds the OLD problem's code, so it is
      // not sent (the first hint must be about the new problem), and the old problem is only
      // archived once the new one has really been set up.
      const { data } = await callCoach({ homework: fullHomework, code: asNew ? "" : allCode, action: "start" });
      if (awayFrom(sentId)) {
        patchSession(sentId, saved => startedSession(saved, { fullHomework, data, asNew, guide: { id: newId(), role: "assistant", answer: t("coachGuideReady") } }));
        return asNew ? "new" : true;
      }
      dirtyRef.current = true;
      if (asNew) {
        setProblems(prev => [...prev, { id: newId(), homework, lesson, coach, history, trace, review, solved }]);
        setSolved(false);
        setHistory([]);
        setReview(null);
        setTrace(null);
        setWrongStreak(0);
        const fresh = newCell();
        setCells(prev => [...prev.filter(c => c.code.trim() || c.result).map(c => (c.old ? c : { ...c, old: true, problemNo: problems.length + 1, verdict: null })), fresh]);
        refocus();
      }
      setHomework(fullHomework);
      setLesson(data.lesson);
      setCoach(data.coach);
      setChat(prev => [...prev, { id: newId(), role: "assistant", answer: t("coachGuideReady") }]);
      return asNew ? "new" : true;
    } catch (err) {
      if (awayFrom(sentId)) {
        patchSession(sentId, saved => ({ ...saved, chat: (saved.chat || []).filter(m => m.id !== userMessage.id) }));
        return false;
      }
      setAskError(apiErrorMessage(err));
      setChat(prev => prev.filter(m => m.id !== userMessage.id));
      setAttachment(sentAttachment);
      return false;
    } finally {
      setAsking(false);
    }
  }

  // Returns false on failure, "new" when the message started a new problem, true otherwise.
  // `newProblem` / `forceAsk` are the student's explicit choice; with neither, the coach
  // decides whether the message is a new problem or a question about the current one.
  async function askQuestion(text, { newProblem = false, forceAsk = false } = {}) {
    if (asking) return false;
    if (homework && newProblem) return startHomework(text, { asNew: true });
    if (!homework) {
      if (!text.trim() && !attachment) {
        setAskError(t("coachNeedHomework"));
        return false;
      }
      return startHomework(text);
    }
    setAskError("");
    setAsking(true);
    if (!forceAsk) {
      let isNewProblem = false;
      try {
        const { data } = await callCoach({ homework, code: "", action: "classify", question: text });
        isNewProblem = Boolean(data?.newProblem);
      } catch {
        // can't tell → treat it as an ordinary question
      }
      if (isNewProblem) {
        setAsking(false);
        return startHomework(text, { asNew: true });
      }
    }
    const userMessage = { id: newId(), role: "user", text };
    const turns = [];
    for (let i = 0; i < chat.length - 1; i++) {
      if (chat[i].role === "user" && chat[i + 1].role === "assistant") turns.push({ q: chat[i].text, a: chat[i + 1].answer });
    }
    const sentId = activeId;
    setChat(prev => [...prev, userMessage]);
    try {
      const { data } = await callCoach({ homework, code: allCode, action: "ask", question: text, chat: turns.slice(-3), solved });
      const reply = { id: newId(), role: "assistant", ...data.ask };
      if (awayFrom(sentId)) {
        patchSession(sentId, saved => ({ ...saved, chat: [...(saved.chat || []), reply] }));
        return true;
      }
      dirtyRef.current = true;
      setChat(prev => [...prev, reply]);
      return true;
    } catch (err) {
      if (awayFrom(sentId)) {
        patchSession(sentId, saved => ({ ...saved, chat: (saved.chat || []).filter(m => m.id !== userMessage.id) }));
        return false;
      }
      setAskError(apiErrorMessage(err));
      setChat(prev => prev.filter(m => m.id !== userMessage.id));
      return false;
    } finally {
      setAsking(false);
    }
  }

  // ---- hint / check / visualize -----------------------------------------
  // Rebuild the lesson (guide, hint 1, concepts) in the language chosen in Settings.
  // The homework and the student's code stay; the old-language hints are replaced.
  async function regenerateLesson() {
    if (busy || !homework) return;
    setLoading("regenerate");
    setError("");
    try {
      const { data } = await callCoach({ homework, code: allCode, action: "start" });
      dirtyRef.current = true;
      setLesson(data.lesson);
      setCoach(data.coach);
      setHistory([]);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading("");
    }
  }

  // Cells marked before problem numbers were stored belong to the most recent earlier problem.
  const cellProblem = c => c.problemNo || problems.length;
  const viewIndex = Math.min(viewProblem ?? problems.length, problems.length);
  const shownCell = viewIndex === problems.length
    ? currentCell
    : cells.find(c => c.old && cellProblem(c) === viewIndex + 1) || { id: `problem-${viewIndex + 1}`, code: "", result: null, old: true, problemNo: viewIndex + 1 };
  const codeOfProblem = index => cells
    .filter(c => (index === problems.length ? !c.old : c.old && cellProblem(c) === index + 1))
    .map(c => c.code).filter(c => c.trim()).join("\n\n");

  // Python, JavaScript, Java, C and C++ are traced by really running them; a program that reads
  // the keyboard needs its input first.
  function traceOptions(code) {
    const codeLanguage = languageFor(code);
    return { codeLanguage, ...(["java", "c", "cpp"].includes(codeLanguage) ? { stdin: askProgramInput(code) } : {}) };
  }

  // `problemIndex`: the problem whose code to visualize / review (the one the panel is showing);
  // `onlyCode`: visualize just this code (the cell whose menu was used).
  async function runCoach(action, onlyCode, problemIndex = problems.length) {
    if (busy) return;
    if (action === "hint") {
      // no hint for a problem that is already solved, none while its check is still running,
      // and none before there is a problem to hint at
      if (!homework || checkingId) return;
      if (solved) { setError(""); return; }
    }
    const isCurrent = problemIndex === problems.length;
    const targetHomework = isCurrent ? homework : problems[problemIndex]?.homework || "";
    const targetCode = onlyCode ?? codeOfProblem(problemIndex);
    if ((action === "trace" || action === "review") && !targetCode.trim()) {
      setError(isCurrent && cells.some(c => c.old && c.code.trim()) ? t("coachNeedNewCode") : t("coachNeedCode"));
      return;
    }
    setLoading(action);
    setError("");
    try {
      // The next hint has to build on the ones already given, so they go with the request.
      const hints = action === "hint" ? [...history, coach].filter(Boolean).map(h => h.hint) : undefined;
      // ...and so do the "how to start" steps, so each hint is about one of them.
      const { data } = await callCoach({ homework: targetHomework, code: action === "hint" ? allCode : targetCode, action, ...(action === "trace" ? traceOptions(targetCode) : {}), ...(hints ? { hints, steps: lesson?.steps || [] } : {}) });
      dirtyRef.current = true;
      if (action === "trace" || action === "review") {
        const key = action === "trace" ? "trace" : "review";
        const value = action === "trace" ? { ...data.trace, code: targetCode.trim().slice(0, 4000) } : data.review;
        if (isCurrent) (action === "trace" ? setTrace : setReview)(value);
        else {
          setProblems(prev => prev.map((pr, i) => (i === problemIndex ? { ...pr, [key]: value } : pr)));
          setReveal({ tab: action === "trace" ? "visualizer" : "review", index: problemIndex, n: Date.now() });
        }
        return;
      }
      if (coach && data.coach?.hint !== coach.hint) setHistory(h => [...h, coach].slice(-19));
      setCoach(data.coach);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading("");
    }
  }

  return (
    // Same frame as the TOPIK Tutor tab: the app sidebar (with this tab's chats), the same page
    // padding and header, so switching tabs only swaps the content below the header.
    <div style={{ display: "flex", minHeight: "100vh", background: "var(--bg)" }}>
      <Sidebar chats={{
        items: sessions.map(x => ({ id: x.id, title: x.title && x.title !== "…" ? x.title : t("sideNewChat") })),
        activeId,
        busy,
        onNew: newChat,
        onPick: id => { const found = sessions.find(x => x.id === id); if (found) openSession(found); },
        onDelete: deleteSession,
      }} />
      <main style={{ marginLeft: "var(--sidebar-w)", flex: 1, minWidth: 0, boxSizing: "border-box", height: "100vh", display: "flex", flexDirection: "column", padding: "34px 40px 14px" }}>
        {header}
        <div style={s.coachShell}>
          <section style={s.coachWorkPanel}>
            <CoachNotebook
              cell={shownCell}
              focusRequest={focusRequest}
              language={notebookLanguage}
              onCode={changeCode}
              onRun={runCell}
              onClearOutput={id => setCells(prev => prev.map(c => (c.id === id ? { ...c, result: null, verdict: null } : c)))}
              onRestart={restartRuntime}
              note={loading ? t("coachPreparing") : !homework ? t("coachHomeworkRight") : problems.length ? t("coachOldCellNo").replace("{n}", viewIndex + 1) : ""}
              onHint={() => runCoach("hint")}
              onVisualize={cell => runCoach("trace", cell.code, cell.old ? cellProblem(cell) - 1 : problems.length)}
              canCoach={Boolean(homework)}
              solved={shownCell.old ? Boolean(problems[viewIndex]?.solved) : solved}
              coachBusy={Boolean(loading) || asking}
              runningId={runningId}
              loadingPython={loadingPython}
              checkingId={checkingId}
            />

            {error && <div style={s.coachError}>{error}</div>}
          </section>

          <CoachAssistantPanel
            key={activeId}
            lesson={lesson}
            coach={coach}
            history={history}
            trace={trace}
            homework={homework}
            problems={problems}
            onRegenerate={regenerateLesson}
            regenerating={loading === "regenerate"}
            reveal={reveal}
            onPageChange={setViewProblem}
            onNextHint={() => runCoach("hint")}
            solved={solved}
            hintLoading={loading === "hint"}
            review={review}
            onReview={index => runCoach("review", undefined, index)}
            reviewLoading={loading === "review"}
            onVisualize={index => runCoach("trace", undefined, index)}
            vizLoading={loading === "trace"}
            sessions={sessions}
            activeId={activeId}
            onOpenSession={openSession}
            onCloseTrace={() => setTrace(null)}
            chat={chat}
            asking={asking}
            askError={askError}
            onAsk={askQuestion}
            homeworkSet={Boolean(homework)}
            attachment={attachment}
            onAttach={selectAttachment}
            onRemoveAttachment={() => setAttachment(null)}
          />
        </div>
      </main>
    </div>
  );
}
