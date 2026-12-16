import { describe, it, expect } from "vitest";
import { SESSION_KEY, clearSession, deadlineIn, loadSession, remainingSeconds, saveSession, unansweredQuestions } from "./examSession";

function memoryStorage() {
  const data = new Map();
  return { getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), removeItem: k => data.delete(k), data };
}

describe("mock exam clock", () => {
  it("ends a part its length after it starts", () => {
    expect(deadlineIn(70 * 60, 1_000)).toBe(1_000 + 70 * 60 * 1000);
  });

  it("counts down in whole seconds and never below zero", () => {
    expect(remainingSeconds(10_500, 10_000)).toBe(1);
    expect(remainingSeconds(10_000, 10_000)).toBe(0);
    expect(remainingSeconds(5_000, 10_000)).toBe(0);
  });
});

describe("unanswered questions", () => {
  const questions = [{ id: "a" }, { id: "b" }, { id: "c" }];

  it("lists choice questions without a pick", () => {
    expect(unansweredQuestions(questions, { a: 2 }, "reading").map(q => q.id)).toEqual(["b", "c"]);
  });

  it("treats blank writing as unanswered", () => {
    expect(unansweredQuestions(questions, { a: "답", b: "   " }, "writing").map(q => q.id)).toEqual(["b", "c"]);
  });
});

describe("saved part", () => {
  const part = { section: "reading", examId: "e1", listeningRound: null, sectionData: { questions: [{ id: "q1" }] }, answers: { q1: 3 }, deadline: 99 };

  it("round-trips through storage", () => {
    const storage = memoryStorage();
    saveSession(part, storage);
    expect(loadSession(storage)).toEqual({ v: 1, ...part });
    clearSession(storage);
    expect(storage.data.has(SESSION_KEY)).toBe(false);
  });

  it("ignores broken or foreign data instead of crashing", () => {
    const storage = memoryStorage();
    storage.setItem(SESSION_KEY, "{not json");
    expect(loadSession(storage)).toBeNull();
    storage.setItem(SESSION_KEY, JSON.stringify({ v: 1, section: "reading" }));
    expect(loadSession(storage)).toBeNull();
    storage.setItem(SESSION_KEY, JSON.stringify({ v: 2, ...part }));
    expect(loadSession(storage)).toBeNull();
  });

  it("keeps working when storage is blocked", () => {
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => { throw new Error("blocked"); } };
    expect(() => saveSession(part, blocked)).not.toThrow();
    expect(loadSession(blocked)).toBeNull();
    expect(() => clearSession(blocked)).not.toThrow();
  });
});
