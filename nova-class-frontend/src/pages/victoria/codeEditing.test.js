import { describe, it, expect } from "vitest";
import { editKey } from "./codeEditing";

// Types `key` into `text`, where "|" marks the cursor (or "[" … "]" a selection), and returns the
// result in the same notation; null when the browser should type normally.
function type(text, key, mods = {}, language = "python") {
  let value = text;
  let start;
  let end;
  if (value.includes("|")) { start = end = value.indexOf("|"); value = value.replace("|", ""); }
  else { start = value.indexOf("«"); value = value.replace("«", ""); end = value.indexOf("»"); value = value.replace("»", ""); }
  const out = editKey({ key, ...mods }, value, start, end, language);
  if (!out) return null;
  return out.start === out.end
    ? out.value.slice(0, out.start) + "|" + out.value.slice(out.start)
    : out.value.slice(0, out.start) + "«" + out.value.slice(out.start, out.end) + "»" + out.value.slice(out.end);
}

describe("editKey: brackets and quotes", () => {
  it("closes brackets and quotes by itself", () => {
    expect(type("print|", "(")).toBe("print(|)");
    expect(type("x = |", "[")).toBe("x = [|]");
    expect(type("if (a) |", "{", {}, "javascript")).toBe("if (a) {|}");
    expect(type("print(|)", '"')).toBe('print("|")');
  });

  it("steps over a closer that is already there instead of doubling it", () => {
    expect(type("print(|)", ")")).toBe("print()|");
    expect(type('print("hi|")', '"')).toBe('print("hi"|)');
  });

  it("wraps a selection", () => {
    expect(type("x = «a + b»", "(")).toBe("x = («a + b»)");
    expect(type("«hello»", '"')).toBe('"«hello»"');
  });

  it("does not pair an apostrophe in a word, or an opener right before a word", () => {
    expect(type("don|", "'")).toBeNull();
    expect(type("|value", "(")).toBeNull();
  });

  it("Backspace inside an empty pair removes both halves", () => {
    expect(type("print(|)", "Backspace")).toBe("print|");
    expect(type("x = [|]", "Backspace")).toBe("x = |");
    expect(type("ab|", "Backspace")).toBeNull();
  });
});

describe("editKey: Enter and indentation", () => {
  it("keeps the indentation and adds a level after ':'", () => {
    expect(type("    x = 1|", "Enter")).toBe("    x = 1\n    |");
    expect(type("for i in range(3):|", "Enter")).toBe("for i in range(3):\n    |");
  });

  it("puts the closer on its own line between a pair", () => {
    expect(type("function f() {|}", "Enter", {}, "javascript")).toBe("function f() {\n    |\n}");
    expect(type("  if (x) {|}", "Enter", {}, "javascript")).toBe("  if (x) {\n      |\n  }");
  });

  it("Tab indents, Shift+Tab outdents, also over several lines", () => {
    expect(type("|x", "Tab")).toBe("    |x");
    expect(type("    |x", "Tab", { shiftKey: true })).toBe("|x");
    expect(type("«a\nb»", "Tab")).toBe("«    a\n    b»");
    expect(type("«    a\n    b»", "Tab", { shiftKey: true })).toBe("«a\nb»");
  });

  it("Backspace in the indentation removes a whole level", () => {
    expect(type("x\n        |", "Backspace")).toBe("x\n    |");
  });
});

describe("editKey: comments", () => {
  it("Ctrl/Cmd + / comments and uncomments the selected lines in the language's style", () => {
    expect(type("«a = 1\nb = 2»", "/", { metaKey: true })).toBe("«# a = 1\n# b = 2»");
    expect(type("«# a = 1\n# b = 2»", "/", { ctrlKey: true })).toBe("«a = 1\nb = 2»");
    expect(type("    let x|", "/", { metaKey: true }, "javascript")).toBe("    // let x|");
    expect(type("SELECT 1|", "/", { metaKey: true }, "sql")).toBe("-- SELECT 1|");
  });

  it("leaves other shortcuts (copy, paste, undo) to the browser", () => {
    expect(type("a|", "c", { metaKey: true })).toBeNull();
    expect(type("a|", "z", { ctrlKey: true })).toBeNull();
  });
});
