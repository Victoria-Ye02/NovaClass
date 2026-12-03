import { describe, it, expect } from "vitest";
import { MAX_NEW_PER_SET, LEVEL_FOCUS, levelAdvice, setsFor } from "./drillPlan";

describe("setsFor: a long range runs as sets the server can write in one request", () => {
  it("keeps a range that fits in one set", () => {
    expect(setsFor(6, 23, 1)).toEqual([{ start: 6, end: 23 }]);
    expect(setsFor(1, MAX_NEW_PER_SET, 1)).toEqual([{ start: 1, end: 20 }]);
  });

  it("splits 25 numbers into 20 + 5, and 1~50 into three sets", () => {
    expect(setsFor(1, 25, 1)).toEqual([{ start: 1, end: 20 }, { start: 21, end: 25 }]);
    expect(setsFor(1, 50, 1)).toEqual([{ start: 1, end: 20 }, { start: 21, end: 40 }, { start: 41, end: 50 }]);
  });

  it("counts questions, not numbers: 3 per number means 6 numbers a set", () => {
    expect(setsFor(1, 10, 3)).toEqual([{ start: 1, end: 6 }, { start: 7, end: 10 }]);
    expect(setsFor(1, 10, 2)).toEqual([{ start: 1, end: 10 }]);
  });

  it("gives nothing for a broken range", () => {
    expect(setsFor(10, 3, 1)).toEqual([]);
    expect(setsFor("", 3, 1)).toEqual([]);
  });
});

describe("levelAdvice: the target level guards the range", () => {
  it("Level 3~4 is told to focus on Q1~38 when reading goes into the long passages", () => {
    const advice = levelAdvice("medium", "reading", 1, 50);
    expect(advice).toMatchObject({ start: 1, end: 38 });
    expect(advice.why).toMatch(/Q39~50/);
    expect(levelAdvice("medium", "reading", 1, 38)).toBeNull();
    expect(levelAdvice("medium", "listening", 25, 40)).toMatchObject({ start: 1, end: 30 });
    expect(levelAdvice("medium", "writing", 51, 54)).toMatchObject({ start: 51, end: 53 });
  });

  it("Level 5~6 covers the whole paper, so it never warns", () => {
    for (const domain of ["reading", "listening", "writing"]) {
      const { start, end } = LEVEL_FOCUS.hard[domain];
      expect(levelAdvice("hard", domain, start, end)).toBeNull();
    }
  });
});
