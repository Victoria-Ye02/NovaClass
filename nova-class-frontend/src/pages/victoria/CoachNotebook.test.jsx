import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import CoachNotebook from "./CoachNotebook";

vi.mock("../../LanguageContext", () => ({ useLang: () => ({ t: key => key }) }));

afterEach(cleanup);

function setup(extra = {}) {
  const props = {
    cell: { id: "a", code: "print(1)", result: null },
    language: "python", onCode: vi.fn(), onRun: vi.fn(),
    onRestart: vi.fn(), onHint: vi.fn(), onVisualize: vi.fn(), canCoach: true, ...extra,
  };
  render(<CoachNotebook {...props} />);
  return props;
}
const open = index => fireEvent.click(screen.getByRole("button", { name: `coachCellMenu [${index}]` }));

describe("CoachNotebook cell menu", () => {
  it("opens a menu with hint and visualize, and each calls its handler", () => {
    const p = setup();
    open(1);
    expect(screen.queryByRole("menuitem", { name: "coachDeleteCell" })).toBeNull();
    fireEvent.click(screen.getByRole("menuitem", { name: "coachGiveHint" }));
    expect(p.onHint).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
    open(1);
    fireEvent.click(screen.getByRole("menuitem", { name: "coachVisualize" }));
    expect(p.onVisualize).toHaveBeenCalledTimes(1);
  });

  it("closes on Escape; visualize is disabled for an empty card; hint needs a homework", () => {
    setup({ canCoach: false, cell: { id: "b", code: "", result: null } });
    open(1);
    expect(screen.getByRole("menuitem", { name: "coachGiveHint" }).disabled).toBe(true);
    expect(screen.getByRole("menuitem", { name: "coachVisualize" }).disabled).toBe(true);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("shows one code card with no add-cell or run-all buttons", () => {
    setup();
    expect(document.querySelectorAll("textarea.coach-answer")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /coachAddCode/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /coachRunAll/ })).toBeNull();
  });
});

describe("CoachNotebook line numbers", () => {
  it("numbers the lines of each cell beside the code", () => {
    setup({ cell: { id: "a", code: "a = 1\nb = 2\nprint(a + b)", result: null } });
    const gutter = document.querySelector("[data-line-numbers]");
    expect(gutter.textContent.trim()).toBe("1\n2\n3");
  });
});

describe("CoachNotebook wrong-line mark", () => {
  it("marks the line the coach says is wrong, in the code and in the line numbers", () => {
    setup({ cell: { id: "a", code: "a = 1\nb = a +\nprint(b)", result: null, verdict: { isCorrect: false, where: "Line 2: b = a +", why: "x" } } });
    expect(document.querySelector("[data-wrong-line]").getAttribute("data-wrong-line")).toBe("2");
    const numbers = [...document.querySelectorAll("[data-line-numbers] span")];
    expect(numbers[1].style.color).toBe("var(--c-bad)");
    expect(numbers[0].style.color).toBe("");
  });

  it("marks nothing when the code is right", () => {
    setup({ cell: { id: "a", code: "print(1)", result: { ok: true, output: "1\n" }, verdict: { isCorrect: true, where: "" } } });
    expect(document.querySelector("[data-wrong-line]")).toBeNull();
  });
});
