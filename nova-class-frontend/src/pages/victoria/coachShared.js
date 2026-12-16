const STORE_KEY = "kmate_coach_sessions_v2";
const MAX_SESSIONS = 30;

export function loadSessions() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORE_KEY));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSessions(list) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(list.slice(0, MAX_SESSIONS)));
  } catch {
    // storage full or blocked — history just won't persist
  }
}

export function newId() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

// The backend often responds with a clear reason (expired token, bad request…).
export function apiErrorMessage(err) {
  if (err.response) {
    const status = err.response.status;
    const serverMsg = err.response.data?.error || err.response.data?.message;
    if (status === 401) return "Your session has expired. Please log out and log back in.";
    if (serverMsg) return serverMsg;
    return `Server error (${status}). Please try again.`;
  }
  return "Cannot reach the server. Please check your connection or try again later.";
}

export const s = {
  coachShell: { flex: 1, minHeight: 0, marginTop: "20px", display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(360px, .9fr)", gap: "16px" },
  coachWorkPanel: { minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: "12px", padding: "10px 18px 16px", background: "var(--c-s1)", border: "1px solid var(--c-line)", borderRadius: "16px", color: "var(--c-ink)" },
  coachLessonPanel: { minHeight: 0, overflowY: "auto", padding: "24px", background: "linear-gradient(150deg, var(--c-s1), var(--c-code))", border: "1px solid var(--c-line)", borderRadius: "16px", color: "var(--c-ink)" },
  coachPanelHead: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "12px", marginBottom: "22px" },
  coachEyebrow: { display: "block", color: "var(--c-acc)", fontSize: "10px", fontWeight: 800, letterSpacing: "1.2px", marginBottom: "5px" },
  coachTitle: { margin: 0, fontSize: "20px", lineHeight: 1.2, color: "var(--c-ink)" },
  codeOnlyBadge: { padding: "5px 8px", border: "1px solid var(--c-acc-line)", borderRadius: "999px", color: "var(--c-acc)", fontSize: "10px", fontWeight: 800, whiteSpace: "nowrap" },
  professorBadge: { padding: "5px 8px", borderRadius: "999px", background: "var(--c-ok-soft)", color: "var(--c-ok)", fontSize: "10px", fontWeight: 800, whiteSpace: "nowrap" },
  coachLabel: { display: "block", marginBottom: "7px", color: "var(--c-mute)", fontSize: "12px", fontWeight: 700 },
  coachBriefInput: { boxSizing: "border-box", width: "100%", resize: "vertical", marginBottom: "16px", padding: "12px", borderRadius: "10px", border: "1px solid var(--c-line)", background: "var(--c-code)", color: "var(--c-ink)", fontSize: "13px", lineHeight: 1.5, outline: "none" },
  coachAttachmentRow: { display: "flex", alignItems: "center", gap: "10px", marginTop: "-7px", marginBottom: "16px", flexWrap: "wrap" },
  coachAttachBtn: { display: "inline-flex", alignItems: "center", gap: "7px", border: "1px solid var(--c-acc-line)", borderRadius: "8px", padding: "8px 10px", background: "var(--c-s2)", color: "var(--c-acc-text)", fontSize: "12px", fontWeight: 700, cursor: "pointer" },
  coachAttachHelp: { color: "var(--c-mute)", fontSize: "11px" },
  coachAttachmentChip: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginTop: "-7px", marginBottom: "16px", padding: "8px 10px", border: "1px solid var(--c-acc-line)", borderRadius: "8px", background: "var(--c-acc-soft)", color: "var(--c-acc-text)", fontSize: "12px", fontWeight: 700 },
  codeEditor: { boxSizing: "border-box", width: "100%", resize: "vertical", padding: "14px", borderRadius: "10px", border: "1px solid var(--c-line)", background: "var(--c-code)", color: "var(--c-info)", fontSize: "13px", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", lineHeight: 1.65, outline: "none" },
  hintCard: { marginTop: "16px", padding: "15px", border: "1px solid var(--c-acc-line)", borderLeft: "3px solid var(--c-acc)", borderRadius: "10px", background: "var(--c-acc-soft)", display: "flex", flexDirection: "column", gap: "8px", fontSize: "13px", lineHeight: 1.5 },
  scaffold: { margin: 0, padding: "12px", borderRadius: "8px", background: "var(--c-code)", border: "1px solid var(--c-line)", color: "var(--c-ink)", overflowX: "auto", fontSize: "14px", lineHeight: 1.8 },
  prevHints: { color: "var(--c-mute)", fontSize: "12px" },
  prevHintItem: { display: "flex", flexDirection: "column", gap: "4px", marginTop: "8px", paddingLeft: "10px", borderLeft: "2px solid var(--c-line)", whiteSpace: "pre-wrap" },
  verdictCard: { display: "flex", flexDirection: "column", gap: "5px", marginTop: "12px", padding: "11px 13px", borderRadius: "10px", fontSize: "13px", lineHeight: 1.5 },
  verdictOk: { border: "1px solid var(--c-ok-line)", background: "var(--c-ok-soft)", color: "var(--c-ok)" },
  verdictBad: { border: "1px solid var(--c-bad-line)", background: "var(--c-bad-soft)", color: "var(--c-bad)" },
  traceCard: { marginBottom: "18px", padding: "14px", borderRadius: "12px", border: "1px solid var(--c-acc-line)", background: "var(--c-code)" },
  traceHead: { display: "flex", alignItems: "center", gap: "10px", marginBottom: "10px" },
  traceStep: { marginLeft: "auto", color: "var(--c-acc-text)", fontSize: "12px", fontWeight: 700 },
  traceClose: { border: "none", background: "transparent", color: "var(--c-mute)", fontSize: "18px", cursor: "pointer", lineHeight: 1 },
  traceBody: { display: "grid", gridTemplateColumns: "minmax(0, 1.3fr) minmax(0, 1fr)", gap: "12px" },
  tracePane: { minWidth: 0 },
  tracePaneTitle: { display: "block", marginBottom: "6px", color: "var(--c-mute)", fontSize: "10px", fontWeight: 800, letterSpacing: "1px", textTransform: "uppercase" },
  traceCode: { margin: 0, padding: "8px 0", borderRadius: "8px", background: "var(--c-code)", border: "1px solid var(--c-line)", overflowX: "auto", fontSize: "13px", lineHeight: 1.7, color: "var(--c-ink)" },
  traceLine: { display: "flex", gap: "10px", padding: "0 10px", borderLeft: "3px solid transparent", whiteSpace: "pre" },
  traceLineOn: { background: "var(--c-acc-soft)", borderLeft: "3px solid var(--c-acc)" },
  traceNum: { width: "16px", flexShrink: 0, textAlign: "right", color: "var(--c-faint)" },
  traceMemory: { display: "flex", flexDirection: "column", gap: "6px" },
  traceVar: { display: "flex", justifyContent: "space-between", gap: "10px", padding: "7px 10px", borderRadius: "8px", background: "var(--c-s1)", border: "1px solid var(--c-line)", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "13px", color: "var(--c-ink)" },
  traceVarChanged: { borderColor: "var(--c-acc)", background: "var(--c-acc-soft)" },
  tracePrinted: { margin: "8px 0 0", padding: "8px 10px", borderRadius: "8px", background: "var(--c-code)", border: "1px dashed var(--c-line)", color: "var(--syn-string)", fontSize: "12px", whiteSpace: "pre-wrap" },
  traceExplain: { margin: "12px 0 0", color: "var(--c-ink)", fontSize: "13px", lineHeight: 1.6 },
  nextStep: { color: "var(--c-mute)", fontSize: "12px" },
  coachActions: { display: "flex", gap: "9px", flexWrap: "wrap", marginTop: "18px" },
  coachPrimaryBtn: { border: "none", borderRadius: "9px", padding: "11px 14px", background: "var(--c-acc)", color: "var(--c-acc-ink)", fontWeight: 800, fontSize: "13px", cursor: "pointer" },
  coachSecondaryBtn: { border: "1px solid var(--c-line)", borderRadius: "9px", padding: "10px 13px", background: "transparent", color: "var(--c-ink)", fontWeight: 700, fontSize: "13px", cursor: "pointer" },
  coachError: { marginTop: "12px", padding: "9px 11px", borderRadius: "8px", background: "var(--c-bad-soft)", color: "var(--c-bad)", fontSize: "12px" },
  lessonContent: { display: "flex", flexDirection: "column", gap: "18px", fontSize: "14px", lineHeight: 1.7 },
  topicPill: { alignSelf: "flex-start", padding: "5px 10px", borderRadius: "999px", color: "var(--c-info)", background: "var(--c-info-soft)", border: "1px solid var(--c-info-line)", fontSize: "12px", fontWeight: 800 },
  whereUsed: { display: "flex", flexDirection: "column", gap: "4px", padding: "13px", borderRadius: "10px", background: "var(--c-s2)", border: "1px solid var(--c-line)" },
  exampleBox: { padding: "13px", borderRadius: "10px", background: "var(--c-code)", border: "1px solid var(--c-line)", color: "var(--c-info)", fontSize: "12px" },
  lessonEmpty: { height: "70%", minHeight: "280px", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", textAlign: "center", gap: "10px", color: "var(--c-mute)", fontSize: "13px" },
};

export const CODE_LINE_PX = 14 * 1.7;

// Scrolls so the line with the cursor is visible: first inside the code box (long code
// scrolls in its card), then the page area around it (Enter on the last line never
// leaves the cursor below the screen).
export function keepCaretInView(box) {
  if (!box) return;
  const padTop = parseFloat(getComputedStyle(box).paddingTop) || 0;
  const line = box.value.slice(0, box.selectionStart ?? 0).split("\n").length - 1;
  const top = padTop + line * CODE_LINE_PX;
  const bottom = top + CODE_LINE_PX;
  if (top < box.scrollTop) box.scrollTop = Math.max(0, top - padTop);
  else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight + padTop;

  const rect = box.getBoundingClientRect();
  const caretTop = rect.top + top - box.scrollTop;
  const caretBottom = caretTop + CODE_LINE_PX;
  let area = box.parentElement;
  while (area && !(/(auto|scroll)/.test(getComputedStyle(area).overflowY) && area.scrollHeight > area.clientHeight)) area = area.parentElement;
  const view = area ? area.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
  const margin = 24;
  const shift = caretBottom + margin > view.bottom ? caretBottom + margin - view.bottom : caretTop - margin < view.top ? caretTop - margin - view.top : 0;
  if (!shift) return;
  if (area) area.scrollTop += shift;
  else if (document.scrollingElement) document.scrollingElement.scrollTop += shift;
}


// Small values kept in this browser so a chat survives leaving the page: the open chat, the tab,
// the unsent text. Empty values are removed.
export function readKey(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}
export function writeKey(key, value) {
  try {
    if (value === null || value === undefined || value === "") localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage blocked: the value just isn't kept
  }
}

// Changes one saved coach chat in storage (used when an answer arrives after the page was left),
// then tells an open coach page so it can show it.
export const COACH_PATCHED = "nova:coach-session-patched";
export function patchStoredSession(id, change) {
  const list = loadSessions();
  const at = list.findIndex(x => x.id === id);
  if (at < 0) return;
  list[at] = change(list[at]);
  saveSessions(list);
  window.dispatchEvent(new CustomEvent(COACH_PATCHED, { detail: id }));
}
