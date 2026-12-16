import { describe, it, expect } from "vitest";
import { wrongLineOf } from "./wrongLine";

const code = "total = 0\nfor i in range(5):\n    total = totl + i\nprint(total)";
const wrong = where => ({ code, verdict: { isCorrect: false, where }, result: null });

describe("wrongLineOf", () => {
  it("reads the line number the coach names, in any of the app's languages", () => {
    expect(wrongLineOf(wrong("Line 3: total = totl + i"))).toBe(3);
    expect(wrongLineOf(wrong("3번째 줄: total = totl + i"))).toBe(3);
    expect(wrongLineOf(wrong("줄 2에서 range가 틀렸어요"))).toBe(2);
    expect(wrongLineOf(wrong("Dòng 4: print(total)"))).toBe(4);
  });

  it("finds the quoted code when no number is given", () => {
    expect(wrongLineOf(wrong("This part: `totl + i`"))).toBe(3);
    expect(wrongLineOf(wrong("문제 부분: print(total)"))).toBe(4);
  });

  it("falls back to the line in the run's error", () => {
    const cell = { code, verdict: null, result: { ok: false, error: 'Traceback:\n  File "<exec>", line 3, in <module>\nNameError: name \'totl\' is not defined', ranCode: code } };
    expect(wrongLineOf(cell)).toBe(3);
  });

  it("marks nothing for correct code, a number past the end, or code edited after the error", () => {
    expect(wrongLineOf({ code, verdict: { isCorrect: true, where: "" }, result: { ok: true } })).toBe(0);
    expect(wrongLineOf(wrong("Line 40: nothing"))).toBe(0);
    expect(wrongLineOf({ code: code + "\n", verdict: null, result: { ok: false, error: "line 3", ranCode: code } })).toBe(0);
  });
});
