// A running mock-exam part kept in this browser, so a reload or a closed tab comes back to the same questions, answers
// and clock (the clock keeps running while the page is closed, like a real exam). Ported from the K-Mate mock exam.
export const SESSION_KEY = "nova-mock-exam";

/** The ms timestamp `seconds` from now: when a part that starts now must end. */
export function deadlineIn(seconds, now = Date.now()) {
  return now + seconds * 1000;
}

/** Seconds left before `deadline` (a ms timestamp), never below 0. */
export function remainingSeconds(deadline, now = Date.now()) {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

/** Questions of the part that have no answer yet (blank text counts as unanswered for writing). */
export function unansweredQuestions(questions, answers, section) {
  return questions.filter(q => (section === "writing" ? !(answers[q.id] || "").trim() : !answers[q.id]));
}

export function saveSession(session, storage = globalThis.localStorage) {
  try {
    storage.setItem(SESSION_KEY, JSON.stringify({ v: 1, ...session }));
  } catch {
    // storage full or blocked: the exam still works, it just cannot be resumed
  }
}

/** The saved part, or null when there is none or it is not one this page can use. */
export function loadSession(storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage.getItem(SESSION_KEY) || "null");
    if (saved?.v !== 1 || !saved.section || !Array.isArray(saved.sectionData?.questions) || !Number.isFinite(saved.deadline)) {
      return null;
    }
    return { ...saved, answers: saved.answers && typeof saved.answers === "object" ? saved.answers : {} };
  } catch {
    return null;
  }
}

export function clearSession(storage = globalThis.localStorage) {
  try {
    storage.removeItem(SESSION_KEY);
  } catch {
    // nothing to clear
  }
}
