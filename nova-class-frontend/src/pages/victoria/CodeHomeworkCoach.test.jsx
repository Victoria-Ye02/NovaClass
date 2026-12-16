import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import API from "../../services/api";
import CodeHomeworkCoach from "./CodeHomeworkCoach";
import { runCode } from "./codeRunner";

vi.mock("../../LanguageContext", () => ({ useLang: () => ({ lang: "en", t: key => key }) }));
vi.mock("../../ThemeContext", () => ({ useTheme: () => ({ theme: "dark", toggleTheme: () => {} }) }));
vi.mock("../../services/api", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock("./codeRunner", () => ({
  runCode: vi.fn(), restartRuntimes: vi.fn(), detectLanguage: () => "", canRun: () => true, LANGUAGE_NAMES: {},
}));

const lessonFor = name => ({
  lesson: { topic: name, explanation: "e", whereUsed: "w", example: "x", language: "python", steps: [`How to start ${name}`], concepts: [] },
  coach: { hint: `First hint for ${name}`, scaffold: "x = ___", nextStep: "go" },
});

// jsdom's localStorage is incomplete here, and the chat history lives in it.
function memoryStorage() {
  const data = new Map();
  return {
    getItem: key => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: key => { data.delete(key); },
    clear: () => data.clear(),
  };
}

beforeEach(() => {
  Element.prototype.scrollTo = vi.fn();
  vi.stubGlobal("localStorage", memoryStorage());
  API.post.mockReset();
  API.post.mockImplementation(async (url, body) => {
    if (url !== "/kmate/code-coach") throw new Error(`unexpected ${url}`);
    if (body.action === "start") return { data: lessonFor(body.homework.includes("sum") ? "SUM" : "COUNT") };
    if (body.action === "classify") return { data: { newProblem: /new task|sum of 1 to n/i.test(body.question) } };
    if (body.action === "ask") return { data: { ask: { answer: `Answer to: ${body.question}` } } };
    if (body.action === "hint") return { data: { coach: { hint: `Next hint (#${body.hints.length + 1})`, scaffold: "y = ___", nextStep: "go on" } } };
    throw new Error(`unexpected action ${body.action}`);
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const aiPanel = () => [...document.querySelectorAll("section")].find(el => el.querySelector('[aria-label="coachMenuTitle"]'));
const sendToPanel = text => {
  const panel = aiPanel();
  fireEvent.change(within(panel).getByRole("textbox"), { target: { value: text } });
  fireEvent.click(within(panel).getByRole("button", { name: "coachSend" }));
};
const goToChat = () => {
  const panel = aiPanel();
  fireEvent.click(within(panel).getByRole("button", { name: "coachMenuTitle" }));
  fireEvent.click(within(panel).getByRole("menuitemradio", { name: /coachTabChat/ }));
};

describe("CodeHomeworkCoach: several problems in one chat", () => {
  it("a second problem is archived above, not replacing the first, and its hints stay separate", async () => {
    render(<MemoryRouter><CodeHomeworkCoach header={null} /></MemoryRouter>);
    sendToPanel("Count from 1 to 5");
    await screen.findByText("First hint for COUNT");

    goToChat();
    fireEvent.click(within(aiPanel()).getByRole("button", { name: /coachModeNew/ }));
    sendToPanel("Write the sum of 1 to n");
    await screen.findByText("First hint for SUM");

    // the new problem shows alone; the earlier one is a page back (arrows, "1/2")
    expect(within(aiPanel()).getByText("Write the sum of 1 to n")).toBeTruthy();
    expect(screen.queryByText("First hint for COUNT")).toBeNull();
    fireEvent.click(within(aiPanel()).getByRole("button", { name: "coachPrevProblem" }));
    expect(within(aiPanel()).getByText("Count from 1 to 5")).toBeTruthy();
    expect(screen.getByText("First hint for COUNT")).toBeTruthy();
    expect(screen.queryByText("First hint for SUM")).toBeNull();

    // the new problem started clean: the first request carried no code from the old one
    const starts = API.post.mock.calls.filter(([, body]) => body.action === "start");
    expect(starts).toHaveLength(2);
    expect(starts[1][1].code).toBe("");
  });

  it("asking for the next hint only sends the NEW problem's hints, not the old problem's", async () => {
    render(<MemoryRouter><CodeHomeworkCoach header={null} /></MemoryRouter>);
    sendToPanel("Count from 1 to 5");
    await screen.findByText("First hint for COUNT");
    goToChat();
    fireEvent.click(within(aiPanel()).getByRole("button", { name: /coachModeNew/ }));
    sendToPanel("Write the sum of 1 to n");
    await screen.findByText("First hint for SUM");

    fireEvent.click(within(aiPanel()).getAllByRole("button", { name: "coachGiveHint" })[0]);
    await screen.findByText("Next hint (#2)");
    const hintCall = API.post.mock.calls.find(([, body]) => body.action === "hint")[1];
    expect(hintCall.hints).toEqual(["First hint for SUM"]);
    expect(hintCall.steps).toEqual(["How to start SUM"]);                 // the steps of THIS problem, to tie the hint to one
    fireEvent.click(within(aiPanel()).getByRole("button", { name: "coachPrevProblem" }));
    expect(screen.getByText("First hint for COUNT")).toBeTruthy();       // the old problem is untouched, a page back
  });

  it("code written for the old problem is not sent to the coach for the new one", async () => {
    render(<MemoryRouter><CodeHomeworkCoach header={null} /></MemoryRouter>);
    fireEvent.change(document.querySelector("textarea.coach-answer"), { target: { value: "print('OLD')" } });
    sendToPanel("Count from 1 to 5");
    await screen.findByText("First hint for COUNT");
    goToChat();
    fireEvent.click(within(aiPanel()).getByRole("button", { name: /coachModeNew/ }));
    sendToPanel("Write the sum of 1 to n");
    await screen.findByText("First hint for SUM");

    const boxes = [...document.querySelectorAll("textarea.coach-answer")];
    expect(boxes.map(b => b.value)).toEqual([""]);                        // one code card, empty for the new problem
    fireEvent.click(within(aiPanel()).getAllByRole("button", { name: "coachGiveHint" })[0]);
    await screen.findByText("Next hint (#2)");
    const hintCall = API.post.mock.calls.find(([, body]) => body.action === "hint")[1];
    expect(hintCall.code).toBe("");
  });

  it("visualizing while looking at problem 1 sends only problem 1's code and question", async () => {
    runCode.mockReset();
    runCode.mockResolvedValue({ ok: true, output: "", error: "" });
    const base = API.post.getMockImplementation();
    API.post.mockImplementation(async (url, body) => (body.action === "trace" ? { data: { trace: { total: 1, steps: [{ line: 1, memory: {}, printed: "", explanation: "x" }] } } } : body.action === "check" ? { data: { check: { isCorrect: true } } } : base(url, body)));
    render(<MemoryRouter><CodeHomeworkCoach header={null} /></MemoryRouter>);
    fireEvent.change(document.querySelector("textarea.coach-answer"), { target: { value: "print('ONE')" } });
    sendToPanel("Count from 1 to 5");
    await screen.findByText("First hint for COUNT");
    goToChat();
    fireEvent.click(within(aiPanel()).getByRole("button", { name: /coachModeNew/ }));
    sendToPanel("Write the sum of 1 to n");
    await screen.findByText("First hint for SUM");
    fireEvent.change(document.querySelector("textarea.coach-answer"), { target: { value: "print('TWO')" } });

    fireEvent.click(within(aiPanel()).getByRole("button", { name: "coachMenuTitle" }));
    fireEvent.click(within(aiPanel()).getByRole("menuitemradio", { name: /coachTabViz/ }));
    fireEvent.click(within(aiPanel()).getByRole("button", { name: "coachPrevProblem" }));   // page 1
    fireEvent.click(within(aiPanel()).getByRole("button", { name: "coachVisualize" }));
    await waitFor(() => expect(API.post.mock.calls.some(([, b]) => b.action === "trace")).toBe(true));
    const trace = API.post.mock.calls.find(([, b]) => b.action === "trace")[1];
    expect(trace.homework).toBe("Count from 1 to 5");
    expect(trace.code).toBe("print('ONE')");
  });

  it("running the code card runs and checks its code", async () => {
    runCode.mockReset();
    runCode.mockResolvedValue({ ok: true, output: "", error: "" });
    const base = API.post.getMockImplementation();
    API.post.mockImplementation(async (url, body) => (body.action === "check" ? { data: { check: { isCorrect: true } } } : base(url, body)));
    render(<MemoryRouter><CodeHomeworkCoach header={null} /></MemoryRouter>);
    sendToPanel("Count from 1 to 5");
    await screen.findByText("First hint for COUNT");
    expect(screen.queryByRole("button", { name: /coachAddCode/ })).toBeNull();
    fireEvent.change(document.querySelector("textarea.coach-answer"), { target: { value: "print('LOWER')" } });

    fireEvent.click(screen.getByRole("button", { name: "coachRun [1]" }));
    await waitFor(() => expect(API.post.mock.calls.some(([, b]) => b.action === "check")).toBe(true));
    expect(runCode).toHaveBeenLastCalledWith(expect.anything(), "print('LOWER')", expect.anything());
    expect(API.post.mock.calls.find(([, b]) => b.action === "check")[1].code).toBe("print('LOWER')");
  });

  it("keeps the earlier problem if setting up the new one fails", async () => {
    render(<MemoryRouter><CodeHomeworkCoach header={null} /></MemoryRouter>);
    sendToPanel("Count from 1 to 5");
    await screen.findByText("First hint for COUNT");
    API.post.mockRejectedValueOnce(new Error("AI is down"));
    goToChat();
    fireEvent.click(within(aiPanel()).getByRole("button", { name: /coachModeNew/ }));
    sendToPanel("Write the sum of 1 to n");
    await waitFor(() => expect(within(aiPanel()).getByRole("textbox").value).toBe("Write the sum of 1 to n"));

    fireEvent.click(within(aiPanel()).getByRole("button", { name: "coachMenuTitle" }));
    fireEvent.click(within(aiPanel()).getByRole("menuitemradio", { name: /coachTabHint/ }));
    expect(screen.getByText("First hint for COUNT")).toBeTruthy();
    expect(screen.queryByText("coachProblemNum")).toBeNull();            // still a single problem
  });

  it("saves both problems so they are still there when the chat is reopened", async () => {
    render(<MemoryRouter><CodeHomeworkCoach header={null} /></MemoryRouter>);
    sendToPanel("Count from 1 to 5");
    await screen.findByText("First hint for COUNT");
    goToChat();
    fireEvent.click(within(aiPanel()).getByRole("button", { name: /coachModeNew/ }));
    sendToPanel("Write the sum of 1 to n");
    await screen.findByText("First hint for SUM");

    // the chat is saved right after each coach response
    const saved = () => JSON.parse(localStorage.getItem("kmate_coach_sessions_v2") || "[]");
    await waitFor(() => expect(saved()[0]?.problems).toHaveLength(1));
    expect(saved()[0].problems[0].homework).toBe("Count from 1 to 5");
    expect(saved()[0].problems[0].coach.hint).toBe("First hint for COUNT");
    expect(saved()[0].homework).toBe("Write the sum of 1 to n");
  });

  describe("without choosing New problem, the coach works out what a message is", () => {
    const startFirstProblem = async () => {
      render(<MemoryRouter><CodeHomeworkCoach header={null} /></MemoryRouter>);
      sendToPanel("Count from 1 to 5");
      await screen.findByText("First hint for COUNT");
      goToChat();
    };
    const classifyCalls = () => API.post.mock.calls.filter(([, body]) => body.action === "classify");

    it("a message that is a new problem gets its own block and hints (reported case)", async () => {
      await startFirstProblem();
      sendToPanel("Write a new task: sum of 1 to n");
      await screen.findByText("First hint for SUM");

      expect(classifyCalls()).toHaveLength(1);
      expect(classifyCalls()[0][1].question).toBe("Write a new task: sum of 1 to n");
      const starts = API.post.mock.calls.filter(([, body]) => body.action === "start");
      expect(starts).toHaveLength(2);
      expect(starts[1][1].code).toBe("");
      fireEvent.click(within(aiPanel()).getByRole("button", { name: "coachPrevProblem" }));
      expect(screen.getByText("First hint for COUNT")).toBeTruthy();         // the old one is kept, a page back
      expect(screen.getByText("1/2")).toBeTruthy();
    });

    it("an ordinary question stays in the chat and does not add a problem", async () => {
      await startFirstProblem();
      sendToPanel("I am stuck, what first?");
      await screen.findByText("Answer to: I am stuck, what first?");
      expect(classifyCalls()).toHaveLength(1);
      expect(API.post.mock.calls.filter(([, body]) => body.action === "start")).toHaveLength(1);
      expect(screen.queryByText("coachProblemNum")).toBeNull();
    });

    it("if the check itself fails it falls back to treating the message as a question", async () => {
      await startFirstProblem();
      const original = API.post.getMockImplementation();
      API.post.mockImplementation(async (url, body) => {
        if (body.action === "classify") throw new Error("classifier down");
        return original(url, body);
      });
      sendToPanel("print hello 3 times");
      await screen.findByText("Answer to: print hello 3 times");
      expect(API.post.mock.calls.filter(([, body]) => body.action === "start")).toHaveLength(1);
    });

    it("choosing 'Ask about this problem' skips the check entirely", async () => {
      await startFirstProblem();
      fireEvent.click(within(aiPanel()).getByRole("button", { name: "coachModeAsk" }));
      sendToPanel("Write a new task: sum of 1 to n");
      await screen.findByText("Answer to: Write a new task: sum of 1 to n");
      expect(classifyCalls()).toHaveLength(0);
    });

    it("the quick-question pills never trigger a new problem", async () => {
      await startFirstProblem();
      fireEvent.click(within(aiPanel()).getByText("coachSuggestStart"));
      await screen.findByText("Answer to: coachSuggestStart");
      expect(classifyCalls()).toHaveLength(0);
    });
  });
});

describe("CodeHomeworkCoach: one code card per problem", () => {
  const renderCoach = () => render(<MemoryRouter><CodeHomeworkCoach header={null} /></MemoryRouter>);
  const cellBoxes = () => [...document.querySelectorAll("textarea.coach-answer")];
  const typeInto = code => fireEvent.change(cellBoxes()[0], { target: { value: code } });
  const run = () => fireEvent.click(screen.getByRole("button", { name: "coachRun [1]" }));

  beforeEach(() => { runCode.mockReset(); runCode.mockResolvedValue({ ok: true, output: "hi\n", error: "" }); });

  it("has one code card, and running it shows the output without adding another card", async () => {
    renderCoach();
    expect(cellBoxes()).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /coachRunAll/ })).toBeNull();
    typeInto("print('hi')");
    run();
    await screen.findByLabelText("Output");
    expect(cellBoxes()).toHaveLength(1);
    expect(cellBoxes()[0].value).toBe("print('hi')");
  });

  it("after a run the cursor goes back into the code card", async () => {
    renderCoach();
    typeInto("print('hi')");
    run();
    await waitFor(() => expect(document.activeElement).toBe(cellBoxes()[0]));
  });

  it("Shift+Enter runs the card and keeps writing in the same card", async () => {
    renderCoach();
    typeInto("print('hi')");
    fireEvent.keyDown(cellBoxes()[0], { key: "Enter", shiftKey: true });
    await waitFor(() => expect(runCode).toHaveBeenCalledTimes(1));
    expect(cellBoxes()).toHaveLength(1);
  });

  it("does nothing for an empty card", () => {
    renderCoach();
    run();
    expect(runCode).not.toHaveBeenCalled();
  });

  it("long code scrolls inside the card instead of growing past the screen", () => {
    renderCoach();
    typeInto(Array.from({ length: 80 }, (_, i) => `print(${i})`).join("\n"));
    const card = document.querySelector("[data-line-numbers]").parentElement;
    expect(card.style.height).toBe("100%");                            // fills the code card, which is fixed to the panel
    expect(cellBoxes()[0].style.overflow).toBe("auto");
  });

  describe("reopening a saved chat", () => {
    const savedSession = cells => ({
      id: "saved-1", title: "Old chat", updatedAt: 1, homework: "", cells, wrongStreak: 0,
      lesson: null, coach: null, history: [], problems: [], trace: null, chat: [],
    });
    const openSaved = async cells => {
      localStorage.setItem("kmate_coach_sessions_v2", JSON.stringify([savedSession(cells)]));
      renderCoach();
      fireEvent.click((await screen.findAllByText("Old chat"))[0]);
    };

    it("keeps a single card as it was", async () => {
      await openSaved([{ id: "c1", code: "print('Hello, Nova!')", result: { ok: true, output: "Hello, Nova!\n", error: "" } }]);
      await waitFor(() => expect(cellBoxes()[0].value).toBe("print('Hello, Nova!')"));
      expect(cellBoxes()).toHaveLength(1);
    });

    it("merges a chat saved with several cells into one card", async () => {
      await openSaved([{ id: "c1", code: "x = 1", result: null }, { id: "c2", code: "print(x)", result: null }, { id: "c3", code: "", result: null }]);
      await waitFor(() => expect(cellBoxes()[0].value).toBe("x = 1\n\nprint(x)"));
      expect(cellBoxes()).toHaveLength(1);
    });

    it("does not show an earlier problem's code in the card", async () => {
      await openSaved([{ id: "c1", code: "print('OLD')", result: null, old: true, problemNo: 1 }, { id: "c2", code: "", result: null }]);
      await waitFor(() => expect(cellBoxes()).toHaveLength(1));
      expect(cellBoxes()[0].value).toBe("");
    });
  });
});

describe("CodeHomeworkCoach: the code card follows the problem page", () => {
  it("going back to problem 1 shows the code last written for it, and problem 2 shows its own", async () => {
    render(<MemoryRouter><CodeHomeworkCoach header={null} /></MemoryRouter>);
    const box = () => document.querySelector("textarea.coach-answer");
    sendToPanel("Count from 1 to 5");
    await screen.findByText("First hint for COUNT");
    fireEvent.change(box(), { target: { value: "print('ONE')" } });
    goToChat();
    fireEvent.click(within(aiPanel()).getByRole("button", { name: /coachModeNew/ }));
    sendToPanel("Write the sum of 1 to n");
    await screen.findByText("First hint for SUM");
    expect(box().value).toBe("");
    fireEvent.change(box(), { target: { value: "print('TWO')" } });

    fireEvent.click(within(aiPanel()).getByRole("button", { name: "coachMenuTitle" }));
    fireEvent.click(within(aiPanel()).getByRole("menuitemradio", { name: /coachTabHint/ }));
    fireEvent.click(within(aiPanel()).getByRole("button", { name: "coachPrevProblem" }));
    await waitFor(() => expect(box().value).toBe("print('ONE')"));
    fireEvent.change(box(), { target: { value: "print('ONE, fixed')" } });       // editing problem 1's code keeps it

    fireEvent.click(within(aiPanel()).getByRole("button", { name: "coachNextProblem" }));
    await waitFor(() => expect(box().value).toBe("print('TWO')"));
    fireEvent.click(within(aiPanel()).getByRole("button", { name: "coachPrevProblem" }));
    await waitFor(() => expect(box().value).toBe("print('ONE, fixed')"));
  });
});

describe("CodeHomeworkCoach: no more hints once the problem is solved", () => {
  const withCheck = isCorrect => {
    const base = API.post.getMockImplementation();
    API.post.mockImplementation(async (url, body) => (body.action === "check" ? { data: { check: { isCorrect: isCorrect(), feedback: "f", where: isCorrect() ? "" : "Line 1: x" } } } : base(url, body)));
  };
  const solve = async () => {
    render(<MemoryRouter><CodeHomeworkCoach header={null} /></MemoryRouter>);
    sendToPanel("Count from 1 to 5");
    await screen.findByText("First hint for COUNT");
    fireEvent.change(document.querySelector("textarea.coach-answer"), { target: { value: "for i in range(1, 6): print(i)" } });
    fireEvent.click(screen.getByRole("button", { name: "coachRun [1]" }));
    await screen.findByText(/coachCorrect/);
  };
  beforeEach(() => { runCode.mockReset(); runCode.mockResolvedValue({ ok: true, output: "1\n", error: "" }); });

  it("the hint button is replaced by a 'solved' card, and the cell menu's hint is off", async () => {
    let right = true;
    withCheck(() => right);
    await solve();
    expect(screen.getByTestId("coach-solved")).toBeTruthy();
    expect(within(aiPanel()).queryByRole("button", { name: "coachGiveHint" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "coachCellMenu [1]" }));
    expect(screen.getByRole("menuitem", { name: "coachGiveHint" }).disabled).toBe(true);
    expect(API.post.mock.calls.some(([, b]) => b.action === "hint")).toBe(false);
  });

  it("a question asked after solving tells the coach it is solved", async () => {
    withCheck(() => true);
    await solve();
    goToChat();
    sendToPanel("give me a hint");
    await screen.findByText("Answer to: give me a hint");
    expect(API.post.mock.calls.find(([, b]) => b.action === "ask")[1].solved).toBe(true);
  });

  it("a later wrong run brings the hints back", async () => {
    let right = true;
    withCheck(() => right);
    await solve();
    right = false;
    fireEvent.change(document.querySelector("textarea.coach-answer"), { target: { value: "for i in range(5): print(i)" } });
    fireEvent.click(screen.getByRole("button", { name: "coachRun [1]" }));
    await screen.findByText(/coachNotYet/);
    expect(screen.queryByTestId("coach-solved")).toBeNull();
    expect(within(aiPanel()).getByRole("button", { name: "coachGiveHint" })).toBeTruthy();
  });

  it("a new problem starts unsolved, and the solved one keeps its card a page back", async () => {
    withCheck(() => true);
    await solve();
    goToChat();
    fireEvent.click(within(aiPanel()).getByRole("button", { name: /coachModeNew/ }));
    sendToPanel("Write the sum of 1 to n");
    await screen.findByText("First hint for SUM");
    expect(screen.queryByTestId("coach-solved")).toBeNull();
    expect(within(aiPanel()).getByRole("button", { name: "coachGiveHint" })).toBeTruthy();
    fireEvent.click(within(aiPanel()).getByRole("button", { name: "coachPrevProblem" }));
    expect(screen.getByTestId("coach-solved")).toBeTruthy();
  });
});

describe("CodeHomeworkCoach: the chat survives leaving the page", () => {
  const show = () => render(<MemoryRouter><CodeHomeworkCoach header={null} /></MemoryRouter>);

  it("coming back shows the same chat and the code typed in it, even if nothing was run", async () => {
    const first = show();
    sendToPanel("Count from 1 to 5");
    await screen.findByText("First hint for COUNT");
    fireEvent.change(document.querySelector("textarea.coach-answer"), { target: { value: "for i in range(" } });
    first.unmount();                                                      // went to another page

    show();
    expect(await screen.findByText("First hint for COUNT")).toBeTruthy();
    expect(document.querySelector("textarea.coach-answer").value).toBe("for i in range(");
  });

  it("an answer that arrives after leaving is in the chat on return", async () => {
    let finish;
    const base = API.post.getMockImplementation();
    API.post.mockImplementation((url, body) => (body.action === "start" ? new Promise(resolve => { finish = () => resolve({ data: lessonFor("COUNT") }); }) : base(url, body)));
    const first = show();
    sendToPanel("Count from 1 to 5");
    await waitFor(() => expect(finish).toBeTypeOf("function"));
    first.unmount();                                                      // left while Nova was still answering
    finish();
    await waitFor(() => expect(JSON.parse(localStorage.getItem("kmate_coach_sessions_v2"))[0].lesson?.topic).toBe("COUNT"));

    show();
    expect(await screen.findByText("First hint for COUNT")).toBeTruthy();
  });

  it("keeps the unsent message", async () => {
    const first = show();
    fireEvent.change(within(aiPanel()).getByRole("textbox"), { target: { value: "half-written question" } });
    first.unmount();
    show();
    expect(within(aiPanel()).getByRole("textbox").value).toBe("half-written question");
  });
});
