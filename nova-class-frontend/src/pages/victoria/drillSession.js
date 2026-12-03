// Smart Drill session rules: ① AI 변형 (one new question per number) → ② 약점 반복 (questions of the types answered wrong, and
// "한 번 더" while some are still wrong, MAX_REVIEW_ROUNDS rounds in all) → 결과. The screen (DrillFlow.jsx) keeps one session per
// drill setting in sessionStorage, so a reload comes back to the same questions and shows only the ones not graded yet.
export const DRILL_STAGES = ["variants", "review"];
export const STAGE_LABELS = { variants: "AI 변형", review: "약점 반복" };
export const MAX_REVIEW_ROUNDS = 2;

const emptyScore = () => ({ correct: 0, total: 0 });

// perNumber and the left-out ids make a different drill; a plain one keeps the key it always had
export function sessionKey({ domain, start, end, difficulty = "", language = "", perNumber = 1, exclude = [] }) {
  const extra = `${perNumber > 1 ? `:x${perNumber}` : ""}${exclude.length ? `:${exclude.join(",")}` : ""}`;
  return `nova-drill:${domain}:${start}-${end}:${difficulty}:${language}${extra}`;
}

export function freshSession() {
  return {
    stage: "variants",
    seenIds: [],          // every question shown in this drill (review leaves them out)
    wrongIds: [],         // answered wrong in ① AI 변형; the first review practises these
    reviewWrongIds: [],   // answered wrong in the current review round; "한 번 더" practises these
    reviewTargets: [],    // the wrong ids the current review round was made for
    reviewRound: 0,       // 0 before the first review, then 1, 2
    scores: { variants: emptyScore(), review: emptyScore() },
    list: null,           // { items, shortage, focus } once the stage's questions are loaded
    answered: {},         // question id -> { choice, correct, answer, explanation, tip }
  };
}

/** The session with the stage's questions loaded. */
export function withList(session, list) {
  const items = list.items || [];
  const score = session.scores[session.stage];
  return {
    ...session,
    // overLimit: numbers left out only because one request may write so many new questions (shortage holds them too)
    list: { items, shortage: list.shortage || [], focus: list.focus || [], overLimit: list.overLimit || [] },
    seenIds: [...new Set([...session.seenIds, ...items.map(i => i.id)])],
    scores: { ...session.scores, [session.stage]: { correct: score.correct, total: score.total + items.length } },
  };
}

/** The session after one question was graded (a second grading of the same question changes nothing). */
export function afterCheck(session, id, result) {
  if (session.stage === "done" || id in session.answered) return session;
  const wrong = !result.correct;
  const score = session.scores[session.stage];
  return {
    ...session,
    answered: { ...session.answered, [id]: result },
    scores: { ...session.scores, [session.stage]: { ...score, correct: score.correct + (result.correct ? 1 : 0) } },
    wrongIds: wrong && session.stage === "variants" ? [...session.wrongIds, id] : session.wrongIds,
    reviewWrongIds: wrong && session.stage === "review" ? [...session.reviewWrongIds, id] : session.reviewWrongIds,
  };
}

/** Every question of the stage has been graded. */
export function stageDone(session) {
  return !!session.list && session.list.items.every(i => i.id in session.answered);
}

/** "한 번 더": the review still had wrong answers and has rounds left. */
export function canRepeat(session) {
  return session.stage === "review" && session.reviewWrongIds.length > 0 && session.reviewRound < MAX_REVIEW_ROUNDS;
}

/** Moves on to the next review round or to the results. */
export function goTo(session, next) {
  if (next === "done") return { ...session, stage: "done", list: null };
  // the first review covers ① AI 변형; "한 번 더" covers what was missed in the last review round
  const targets = session.stage === "variants" ? session.wrongIds : session.reviewWrongIds;
  return { ...session, stage: "review", reviewRound: session.reviewRound + 1, reviewTargets: targets, reviewWrongIds: [], list: null };
}

export function loadSession(key, storage = globalThis.sessionStorage) {
  try {
    const saved = JSON.parse(storage.getItem(key) || "null");
    const valid = saved && (saved.stage === "done" || DRILL_STAGES.includes(saved.stage)) && saved.scores?.variants && saved.scores?.review
      && saved.answered && typeof saved.answered === "object" && Array.isArray(saved.seenIds);
    return valid ? saved : null;
  } catch {
    return null;
  }
}

export function saveSession(key, session, storage = globalThis.sessionStorage) {
  try {
    storage.setItem(key, JSON.stringify(session));
  } catch {
    // storage full or blocked: the drill goes on, it just cannot be resumed
  }
}

export function clearSession(key, storage = globalThis.sessionStorage) {
  try {
    storage.removeItem(key);
  } catch {
    // nothing to clear
  }
}
