import { describe, it, expect } from "vitest";
import {
  afterCheck, canRepeat, clearSession, freshSession, goTo, loadSession, saveSession, sessionKey, stageDone, withList,
} from "./drillSession";

const items = ids => ({ items: ids.map(id => ({ id })), shortage: [], focus: [] });
const right = { correct: true, answer: "A" };
const wrong = { correct: false, answer: "B" };

function memoryStorage() {
  const data = new Map();
  return { getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), removeItem: k => data.delete(k), data };
}

describe("drill session", () => {
  it("keeps one session per setting", () => {
    expect(sessionKey({ domain: "reading", start: 13, end: 15, difficulty: "hard", language: "my" })).toBe("nova-drill:reading:13-15:hard:my");
  });

  it("counts the loaded questions and remembers every question shown", () => {
    const s = withList(freshSession(), items(["a", "b", "c"]));
    expect(s.scores.variants).toEqual({ correct: 0, total: 3 });
    expect(s.seenIds).toEqual(["a", "b", "c"]);
    expect(stageDone(s)).toBe(false);
  });

  it("grades each question once and collects the wrong ones of ① AI 변형", () => {
    let s = withList(freshSession(), items(["a", "b"]));
    s = afterCheck(s, "a", right);
    s = afterCheck(s, "b", wrong);
    expect(afterCheck(s, "b", right)).toBe(s);                         // a second grading changes nothing
    expect(s.scores.variants).toEqual({ correct: 1, total: 2 });
    expect(s.wrongIds).toEqual(["b"]);
    expect(stageDone(s)).toBe(true);
  });

  it("the first review practises the wrong answers of ① and each round that is still wrong allows 한 번 더, with no round limit", () => {
    let s = withList(freshSession(), items(["a", "b"]));
    s = afterCheck(afterCheck(s, "a", wrong), "b", right);
    s = goTo(s, "review");
    expect(s).toMatchObject({ stage: "review", reviewRound: 1, reviewTargets: ["a"], list: null });
    s = afterCheck(withList(s, items(["r1", "r2"])), "r1", wrong);
    s = afterCheck(s, "r2", right);
    expect(canRepeat(s)).toBe(true);
    s = goTo(s, "review");
    expect(s).toMatchObject({ reviewRound: 2, reviewTargets: ["r1"], reviewWrongIds: [] });
    s = afterCheck(withList(s, items(["r3"])), "r3", wrong);
    expect(canRepeat(s)).toBe(true);                                  // still wrong: another round
    s = goTo(s, "review");
    expect(s).toMatchObject({ reviewRound: 3, reviewTargets: ["r3"] });
    s = afterCheck(withList(s, items(["r4"])), "r4", right);
    expect(canRepeat(s)).toBe(false);                                 // every answer right: no more rounds
    expect(s.scores.review).toEqual({ correct: 2, total: 4 });
    expect(s.seenIds).toEqual(["a", "b", "r1", "r2", "r3", "r4"]);
  });

  it("ends with the results", () => {
    expect(goTo(withList(freshSession(), items(["a"])), "done")).toMatchObject({ stage: "done", list: null });
  });
});

describe("saved session", () => {
  it("round-trips and ignores broken data", () => {
    const storage = memoryStorage();
    const s = afterCheck(withList(freshSession(), items(["a"])), "a", wrong);
    saveSession("k", s, storage);
    expect(loadSession("k", storage)).toEqual(s);
    storage.setItem("k", "{broken");
    expect(loadSession("k", storage)).toBeNull();
    storage.setItem("k", JSON.stringify({ stage: "elsewhere" }));
    expect(loadSession("k", storage)).toBeNull();
    clearSession("k", storage);
    expect(storage.data.has("k")).toBe(false);
  });

  it("keeps working when storage is blocked", () => {
    const blocked = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); }, removeItem: () => { throw new Error("x"); } };
    expect(loadSession("k", blocked)).toBeNull();
    expect(() => saveSession("k", freshSession(), blocked)).not.toThrow();
    expect(() => clearSession("k", blocked)).not.toThrow();
  });
});
