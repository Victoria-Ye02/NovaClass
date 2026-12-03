// Smart Drill planning rules, kept apart from the screen so they can be tested on their own.

// The server writes at most this many new questions per request (drill.js MAX_GENERATED_PER_REQUEST); a longer range is
// run as several sets, one after another, so no number is silently dropped.
export const MAX_NEW_PER_SET = 20;

/** The range start~end split into sets of at most MAX_NEW_PER_SET questions (perNumber questions per number). */
export function setsFor(start, end, perNumber = 1) {
  if (start === "" || end === "") return [];                       // an empty box is not question 0
  const first = Number(start), last = Number(end);
  if (!Number.isInteger(first) || !Number.isInteger(last) || first < 1 || first > last) return [];
  const size = Math.max(1, Math.floor(MAX_NEW_PER_SET / Math.max(1, perNumber)));
  const sets = [];
  for (let s = first; s <= last; s += size) sets.push({ start: s, end: Math.min(last, s + size - 1) });
  return sets;
}

// Where each target level should spend its practice, per section (the same plan as the level's Master Tip).
// Level 3~4 (120~189 points) is won on the first two thirds of the paper; Level 5~6 needs the long passages too.
export const LEVEL_FOCUS = {
  medium: {
    reading: { start: 1, end: 38, why: "Q39~50 are the long Level 5~6 passages. For Level 3~4, get Q1~38 right first." },
    listening: { start: 1, end: 30, why: "Q31~50 are the lectures and debates that decide Level 5~6. For Level 3~4, get Q1~30 right first." },
    writing: { start: 51, end: 53, why: "Q54 (the 600~700 character essay) is a Level 5~6 task. For Level 3~4, finish Q51~53 first." },
  },
  hard: {
    reading: { start: 1, end: 50, why: "" },
    listening: { start: 1, end: 50, why: "" },
    writing: { start: 51, end: 54, why: "" },
  },
};

/** Advice when the chosen range goes past what the target level should focus on, else null. */
export function levelAdvice(level, domain, start, end) {
  const focus = LEVEL_FOCUS[level]?.[domain];
  if (!focus || !focus.why) return null;
  const first = Number(start), last = Number(end);
  if (!Number.isInteger(first) || !Number.isInteger(last)) return null;
  if (first >= focus.start && last <= focus.end) return null;
  return { ...focus };
}
