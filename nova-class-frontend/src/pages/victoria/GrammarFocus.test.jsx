// Grammar & Meaning › core grammar: the grammar part of each example sentence is highlighted (ported from captain-teemo's
// grammar.json `focus`, now on every example), without changing what is read aloud or what the search finds.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";

vi.mock("../../components/Sidebar", () => ({ default: () => <nav>sidebar</nav> }));
const language = { lang: "en" };
vi.mock("../../LanguageContext", () => ({ useLang: () => language }));
vi.mock("../../services/api", () => ({ default: { post: vi.fn(), get: vi.fn() } }));

import GrammarMeaning from "./GrammarMeaning";
import { CORE_GRAMMAR } from "./coreGrammar";

function memoryStorage() {
  const data = new Map();
  return { getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, String(v)); }, removeItem: k => { data.delete(k); } };
}
beforeEach(() => { language.lang = "en"; vi.stubGlobal("localStorage", memoryStorage()); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const allExamples = CORE_GRAMMAR.flatMap(g => g.examples.map(ex => ({ no: g.no, ...ex })));

describe("core grammar example focus", () => {
  it("every example sentence names its grammar part, written exactly as it appears in the sentence", () => {
    expect(allExamples).toHaveLength(33);
    for (const ex of allExamples) {
      expect(ex.focus, `grammar ${ex.no}: ${ex.ko}`).toBeTruthy();
      expect(ex.ko.includes(ex.focus), `grammar ${ex.no}: "${ex.focus}" in "${ex.ko}"`).toBe(true);
    }
  });

  it("keeps captain-teemo's four focus phrases where they cover the same words", () => {
    const focusOf = ko => allExamples.find(ex => ex.ko === ko).focus;
    expect(focusOf("비가 오면 집에 있을 거예요.")).toBe("오면");
    expect(focusOf("아무리 바빠도 식사는 꼭 하세요.")).toBe("바빠도");
    expect(focusOf("먹든지 말든지 마음대로 하세요.")).toContain("든지");
    expect(focusOf("이 식당은 음식이 맛있는 데다가 값도 싸요.")).toContain("는 데다가");
  });

  it("marks the focus inside each example on the cards, and the sentence still reads in full", () => {
    render(<GrammarMeaning />);
    const marks = screen.getAllByTestId("example-focus");
    expect(marks).toHaveLength(33);
    expect(marks.every(m => m.tagName === "MARK")).toBe(true);
    const first = screen.getAllByTestId("core-row")[0];
    const mark = within(first).getByTestId("example-focus");
    expect(mark.textContent).toBe("오면");
    expect(mark.parentElement.textContent).toBe("비가 오면 집에 있을 거예요.");
  });

  it("both senses of a two-sense grammar (-도록) get their own mark", () => {
    render(<GrammarMeaning />);
    const row = screen.getAllByTestId("core-row")[9];
    expect(within(row).getAllByTestId("example-focus").map(m => m.textContent)).toEqual(["잊어버리지 않도록", "쉬도록"]);
  });

  it("the speaker still reads the whole sentence, not only the marked part", () => {
    render(<GrammarMeaning />);
    const row = screen.getAllByTestId("core-row")[0];
    expect(within(row).getByRole("button", { name: "Play: 비가 오면 집에 있을 거예요." })).toBeTruthy();
  });

  it("the grammar search still finds a sentence across the marked part", () => {
    render(<GrammarMeaning />);
    fireEvent.change(screen.getByTestId("grammar-search"), { target: { value: "오면 집에" } });
    const rows = screen.getAllByTestId("core-row");
    expect(rows).toHaveLength(1);
    expect(within(rows[0]).getByTestId("example-focus").textContent).toBe("오면");
  });

  it("the mark uses the theme colours, so it follows light and dark mode", () => {
    render(<GrammarMeaning />);
    const mark = screen.getAllByTestId("example-focus")[0];
    expect(mark.style.background).toBe("var(--primary-tint)");
    expect(mark.style.color).toBe("var(--primary-text)");
  });
});
