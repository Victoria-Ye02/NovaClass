import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@elevenlabs/client", () => ({ Conversation: {} }));
vi.mock("../../components/Sidebar", () => ({ default: () => <nav>sidebar</nav> }));
vi.mock("./CodeHomeworkCoach", () => ({ default: () => null }));
vi.mock("../../LanguageContext", () => ({ useLang: () => ({ lang: "en", t: key => key }) }));
vi.mock("../../services/api", () => ({ default: { get: vi.fn(), post: vi.fn() } }));

import API from "../../services/api";
import SmartDrill from "./SmartDrill";
import { toAsciiDigits, clampQuestion } from "./questionNumber";

function memoryStorage() {
  const data = new Map();
  return { getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, String(v)); }, removeItem: k => { data.delete(k); }, clear: () => data.clear() };
}
beforeEach(() => { vi.stubGlobal("sessionStorage", memoryStorage()); vi.clearAllMocks(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Smart Drill page", () => {
  it("shows only skill, question span, and a single start-practice action", async () => {
    API.get.mockImplementation(async url => url === "/kmate/quiz/options"
      ? { data: { types: [{ key: "sentence_order", label: "Sentence order", ko: "문장 순서", description: "" }], difficulties: [{ key: "easy", label: "Easy" }] } }
      : { data: { attempts: 1, averageScore: 50, weaknesses: [{ weakness: "피동 표현", asked: 2, wrong: 1, accuracy: 50 }] } });
    render(<MemoryRouter><SmartDrill /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "Smart Drill" })).toBeTruthy();
    const skills = await screen.findByTestId("domain-picker");
    expect(skills.textContent).toContain("Reading");
    expect(screen.queryByTestId("type-picker")).toBeNull();
    expect(screen.queryByText("Number of Questions")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Reading/ }));
    expect(screen.getByTestId("range-start")).toBeTruthy();
    expect(screen.getByTestId("range-end")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Start Smart Practice/ })).toBeTruthy();
  });

  it("starts ① AI 변형 with one question per selected number and grades each answer on the server as it is picked", async () => {
    API.get.mockImplementation(async url => url === "/kmate/quiz/options"
      ? { data: { types: [], difficulties: [] } }
      : { data: { attempts: 0, averageScore: 0, weaknesses: [] } });
    API.post.mockImplementation(async url => url === "/kmate/drill/check"
      ? { data: { correct: true, answer: "A", explanation: "설명", tip: "" } }
      : { data: { items: [
        { id: "dq_00000000000000000001", domain: "reading", number: 6, typeLabel: "5~8번 · 주제", question: "첫 번째 문제", passage: "", options: ["A) 하나", "B) 둘", "C) 셋", "D) 넷"] },
        { id: "dq_00000000000000000002", domain: "reading", number: 7, typeLabel: "5~8번 · 주제", question: "두 번째 문제", passage: "", options: ["A) 하나", "B) 둘", "C) 셋", "D) 넷"] },
      ], total: 2, shortage: [] } });
    render(<MemoryRouter><SmartDrill /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: /Reading/ }));
    fireEvent.change(screen.getByTestId("range-start"), { target: { value: "6" } });
    fireEvent.change(screen.getByTestId("range-end"), { target: { value: "23" } });
    fireEvent.click(screen.getByRole("button", { name: /Start Smart Practice/ }));
    await screen.findByText(/첫 번째 문제/);
    expect(API.post).toHaveBeenCalledWith("/kmate/drill/variants", { domain: "reading", start: 6, end: 23, difficulty: "hard", language: "en" });
    expect(screen.getAllByTestId("drill-item")).toHaveLength(2);
    expect(screen.queryByText("설명")).toBeNull();                                   // no answer or explanation before grading
    fireEvent.click(within(screen.getAllByTestId("drill-item")[0]).getByRole("button", { name: /하나/ }));
    expect(await screen.findByText("설명")).toBeTruthy();
    expect(API.post).toHaveBeenCalledWith("/kmate/drill/check", { id: "dq_00000000000000000001", answer: "A" });
  });

  describe("the question number boxes", () => {
    const openReading = async () => {
      API.get.mockImplementation(async url => url === "/kmate/quiz/options" ? { data: { types: [], difficulties: [] } } : { data: { attempts: 0, averageScore: 0, weaknesses: [] } });
      render(<MemoryRouter><SmartDrill /></MemoryRouter>);
      fireEvent.click(await screen.findByRole("button", { name: /Reading/ }));
    };

    it("are text boxes that start with the whole section, so any keyboard layout can type in them", async () => {
      await openReading();
      for (const id of ["range-start", "range-end"]) {
        expect(screen.getByTestId(id).type).toBe("text");
        expect(screen.getByTestId(id).getAttribute("inputmode")).toBe("numeric");
      }
      expect(screen.getByTestId("range-start").value).toBe("1");
      expect(screen.getByTestId("range-end").value).toBe("50");
    });

    it("turn Burmese and full-width digits into 0-9 and drop letters", async () => {
      await openReading();
      fireEvent.change(screen.getByTestId("range-start"), { target: { value: "၅" } });
      expect(screen.getByTestId("range-start").value).toBe("5");
      fireEvent.change(screen.getByTestId("range-end"), { target: { value: "１２abc" } });
      expect(screen.getByTestId("range-end").value).toBe("12");
      fireEvent.change(screen.getByTestId("range-end"), { target: { value: "၂၀" } });
      expect(screen.getByTestId("range-end").value).toBe("20");
    });

    it("can be emptied and retyped, and are put right when the student leaves them", async () => {
      await openReading();
      const start = screen.getByTestId("range-start");
      fireEvent.change(start, { target: { value: "" } });
      expect(start.value).toBe("");                                           // the box really can be cleared
      fireEvent.change(start, { target: { value: "7" } });
      expect(start.value).toBe("7");
      fireEvent.change(start, { target: { value: "" } });
      fireEvent.blur(start);
      expect(start.value).toBe("1");                                          // empty -> the first question
      fireEvent.change(screen.getByTestId("range-end"), { target: { value: "99" } });
      fireEvent.blur(screen.getByTestId("range-end"));
      expect(screen.getByTestId("range-end").value).toBe("50");               // too big -> the last question
    });

    it("selects the whole number when the student clicks into a box, so typing replaces it", async () => {
      await openReading();
      for (const id of ["range-start", "range-end"]) {
        const box = screen.getByTestId(id);
        fireEvent.focus(box);
        expect([box.selectionStart, box.selectionEnd]).toEqual([0, box.value.length]);
        expect(box.value.length).toBeGreaterThan(0);
      }
    });

    it("sends the Burmese-typed span as numbers to ① AI 변형", async () => {
      await openReading();
      API.post.mockResolvedValue({ data: { items: [], total: 0, shortage: [6, 7, 8] } });
      fireEvent.change(screen.getByTestId("range-start"), { target: { value: "၆" } });
      fireEvent.change(screen.getByTestId("range-end"), { target: { value: "၈" } });
      fireEvent.click(screen.getByRole("button", { name: /Start Smart Practice/ }));
      await waitFor(() => expect(API.post).toHaveBeenCalledWith("/kmate/drill/variants", expect.objectContaining({ start: 6, end: 8 })));
    });
  });

  it("converts digits and clamps question numbers", () => {
    expect(toAsciiDigits("၁၂၃")).toBe("12");                                  // at most 2 digits
    expect(toAsciiDigits("４７")).toBe("47");
    expect(toAsciiDigits("a1b2")).toBe("12");
    expect(toAsciiDigits(undefined)).toBe("");
    expect(clampQuestion("", 1, 50, 1)).toBe("1");
    expect(clampQuestion("0", 1, 50, 1)).toBe("1");
    expect(clampQuestion("60", 1, 50, 1)).toBe("50");
    expect(clampQuestion("52", 51, 54, 51)).toBe("52");
  });

  it("shows one ※ in front of the instruction even when the model wrote its own", async () => {
    API.get.mockImplementation(async url => url === "/kmate/quiz/options" ? { data: { types: [], difficulties: [] } } : { data: { attempts: 0, averageScore: 0, weaknesses: [] } });
    API.post.mockResolvedValue({ data: { items: [{ id: "dq_00000000000000000003", domain: "listening", number: 1, typeLabel: "1~3번 · 그림", question: "※ ※ [1~2] 다음을 듣고 알맞은 그림을 고르십시오.", passage: "남자: 안녕하세요.", options: ["A) a", "B) b", "C) c", "D) d"] }], total: 1, shortage: [] } });
    render(<MemoryRouter><SmartDrill /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: /Listening/ }));
    fireEvent.change(screen.getByTestId("range-start"), { target: { value: "1" } });
    fireEvent.change(screen.getByTestId("range-end"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: /Start Smart Practice/ }));
    expect((await screen.findByTestId("drill-instruction")).textContent).toBe("※ [1~2] 다음을 듣고 알맞은 그림을 고르십시오.");
    expect(screen.getByTestId("quiz-listening")).toBeTruthy();                       // a Listen button, script hidden until answered
    expect(screen.queryByTestId("quiz-script")).toBeNull();
  });

  it("labels each question with its exam number and type, and shows the ※ instruction above the text", async () => {
    API.get.mockImplementation(async url => url === "/kmate/quiz/options" ? { data: { types: [], difficulties: [] } } : { data: { attempts: 0, averageScore: 0, weaknesses: [] } });
    API.post.mockResolvedValue({ data: { items: [
      { id: "dq_00000000000000000006", number: 6, domain: "reading", typeLabel: "5~8번 · 광고·안내문 주제", question: "무엇에 대한 글입니까?", passage: "신선한 우유, 오늘 아침에 짠 우유입니다.", options: ["A) 우유", "B) 빵", "C) 물", "D) 차"] },
      { id: "dq_00000000000000000007", number: 7, domain: "reading", typeLabel: "5~8번 · 광고·안내문 주제", question: "다음 글의 내용과 같은 것을 고르십시오.", passage: "도서관은 오후 6시까지 엽니다.", options: ["A) 1", "B) 2", "C) 3", "D) 4"] },
    ], total: 2, shortage: [] } });
    render(<MemoryRouter><SmartDrill /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: /Reading/ }));
    fireEvent.change(screen.getByTestId("range-start"), { target: { value: "6" } });
    fireEvent.change(screen.getByTestId("range-end"), { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: /Start Smart Practice/ }));
    await screen.findByText("신선한 우유, 오늘 아침에 짠 우유입니다.");
    expect(screen.getAllByTestId("drill-number").map(n => n.textContent)).toEqual(["1. 6번 유형 · 광고·안내문 주제 · AI 연습", "2. 7번 유형 · 광고·안내문 주제 · AI 연습"]);
    const first = screen.getAllByTestId("drill-item")[0];
    const instruction = within(first).getByTestId("drill-instruction");
    expect(instruction.textContent).toBe("※ 무엇에 대한 글입니까?");
    const passage = within(first).getByTestId("quiz-passage");
    expect(instruction.compareDocumentPosition(passage) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();   // the instruction comes first, then the text
    expect(API.post).toHaveBeenCalledWith("/kmate/drill/variants", expect.objectContaining({ start: 6, end: 7 }));
  });
});

describe("the Master Tip follows the chosen level", () => {
  it("gives a short goal for each skill, for Level 3~4 and for Level 5~6", async () => {
    API.get.mockImplementation(async url => url === "/kmate/quiz/options" ? { data: { types: [], difficulties: [] } } : { data: { attempts: 0, averageScore: 0, weaknesses: [] } });
    render(<MemoryRouter><SmartDrill /></MemoryRouter>);
    expect(await screen.findByText(/TOPIK Level 5~6 Master Tip/)).toBeTruthy();              // Level 5~6 is chosen at the start
    fireEvent.click(screen.getByRole("button", { name: /Level 3~4/ }));
    expect(screen.getByText(/TOPIK Level 3~4 Master Tip/)).toBeTruthy();
    expect(screen.getByText(/Q1~25 all correct/)).toBeTruthy();
    expect(screen.getByText(/Q1~20 all correct/)).toBeTruthy();
    expect(screen.getByText(/Finish Q51~52/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Level 5~6/ }));
    expect(screen.getByText(/TOPIK Level 5~6 Master Tip/)).toBeTruthy();
  });
});

describe("practising a missed point again", () => {
  it("asks for the chosen number of new questions of that one point", async () => {
    API.get.mockImplementation(async url => url === "/kmate/quiz/options" ? { data: { types: [], difficulties: [] } } : { data: { attempts: 2, averageScore: 40, weaknesses: [{ source: "quiz", weakness: "피동 표현", asked: 4, wrong: 3, accuracy: 25 }, { source: "exam", skillArea: "reading", weakness: "short article fill in", asked: 6, wrong: 4, accuracy: 33 }] } });
    API.post.mockResolvedValue({ data: { questions: [{ question: "연습 문제", options: ["A) a", "B) b", "C) c", "D) d"], answer: "A", explanation: "…" }] } });
    render(<MemoryRouter><SmartDrill /></MemoryRouter>);
    const choose = await screen.findByLabelText("Questions to practise: short article fill in");
    fireEvent.change(choose, { target: { value: "8" } });
    fireEvent.click(within(choose.closest("li")).getByRole("button", { name: "Practice" }));
    await screen.findByText(/연습 문제/);
    expect(API.post).toHaveBeenCalledWith("/kmate/quiz/followup", expect.objectContaining({
      weaknesses: ["TOPIK II reading question type: short article fill in"], count: 8,
    }));
  });
});

describe("missed question numbers", () => {
  const withNumbers = () => API.get.mockImplementation(async url => url === "/kmate/quiz/options" ? { data: { types: [], difficulties: [] } } : { data: { attempts: 2, averageScore: 40, weaknesses: [{ source: "quiz", weakness: "피동 표현", asked: 4, wrong: 3, accuracy: 25 }], missedNumbers: [{ domain: "reading", number: 13, asked: 4, wrong: 3, accuracy: 25 }, { domain: "listening", number: 7, asked: 2, wrong: 2, accuracy: 0 }] } });

  it("lists the exam numbers the student got wrong instead of the point names", async () => {
    withNumbers();
    render(<MemoryRouter><SmartDrill /></MemoryRouter>);
    const list = await screen.findByTestId("missed-numbers");
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(within(list).getByText("Reading Q13")).toBeTruthy();
    expect(within(list).getByText("Listening Q7")).toBeTruthy();
    expect(screen.queryByText("피동 표현")).toBeNull();
    expect(screen.getByText("2 to review", { selector: "span" })).toBeTruthy();
  });

  it("practises one number again: new questions for that number, shown under that number", async () => {
    withNumbers();
    API.post.mockResolvedValue({ data: { questions: [{ question: "연습 A", options: ["A) a", "B) b", "C) c", "D) d"], answer: "A", explanation: "…" }, { question: "연습 B", options: ["A) a", "B) b", "C) c", "D) d"], answer: "B", explanation: "…" }] } });
    render(<MemoryRouter><SmartDrill /></MemoryRouter>);
    const choose = await screen.findByLabelText("Questions to practise: reading Q13");
    fireEvent.change(choose, { target: { value: "8" } });
    fireEvent.click(within(choose.closest("li")).getByRole("button", { name: "Practice" }));
    await screen.findByText(/연습 A/);
    expect(API.post).toHaveBeenCalledWith("/kmate/quiz/generate", expect.objectContaining({ domain: "reading", startQuestion: 13, endQuestion: 13, count: 8 }));
    expect(screen.getAllByTestId("drill-number").map(n => n.textContent)).toEqual(["Question 13", "Question 13"]);
  });
});

describe("Smart Drill: what came over from captain-teemo", () => {
  const items = [{ id: "dq_00000000000000000009", domain: "reading", number: 13, typeLabel: "13~15번 · 문장 순서 배열", question: "순서", passage: "", options: ["A) 가", "B) 나", "C) 다", "D) 라"] }];
  const withWeak = weak => API.get.mockImplementation(async url => url === "/kmate/quiz/options"
    ? { data: { types: [], difficulties: [] } }
    : { data: { attempts: 3, averageScore: 40, weaknesses: [], missedNumbers: [], ...weak } });
  beforeEach(() => { API.post.mockResolvedValue({ data: { items, total: 1, shortage: [] } }); });

  it("lists the weakest question types and drills one over its whole number range", async () => {
    withWeak({ weakTypes: [{ domain: "reading", typeKey: "r-13-15", label: "13~15번 · 문장 순서 배열", start: 13, end: 15, asked: 4, wrong: 3, accuracy: 25 }] });
    render(<MemoryRouter><SmartDrill /></MemoryRouter>);
    const card = await screen.findByTestId("weak-types");
    await waitFor(() => expect(card.textContent).toContain("13~15번 · 문장 순서 배열"));
    expect(card.textContent).toContain("3 wrong of 4 (25%)");
    fireEvent.click(within(card).getByRole("button", { name: "Drill 13~15번 · 문장 순서 배열" }));
    await waitFor(() => expect(API.post).toHaveBeenCalledWith("/kmate/drill/variants", expect.objectContaining({ domain: "reading", start: 13, end: 15 })));
  });

  it("asks for 2 questions per number when that is chosen", async () => {
    withWeak({});
    render(<MemoryRouter><SmartDrill /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: /Reading/ }));
    fireEvent.change(screen.getByTestId("range-start"), { target: { value: "1" } });
    fireEvent.change(screen.getByTestId("range-end"), { target: { value: "3" } });
    fireEvent.click(within(screen.getByTestId("per-number")).getByRole("button", { name: "2" }));
    expect(screen.getByText(/6 questions/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Start Smart Practice/ }));
    await waitFor(() => expect(API.post).toHaveBeenCalledWith("/kmate/drill/variants", expect.objectContaining({ start: 1, end: 3, perNumber: 2 })));
  });

  it("opened from a wrong past-exam answer (?domain=&start=&end=) it starts that number's drill straight away", async () => {
    withWeak({});
    render(<MemoryRouter initialEntries={["/topik-hub/smart-drill?domain=listening&start=7&end=7"]}><SmartDrill /></MemoryRouter>);
    await waitFor(() => expect(API.post).toHaveBeenCalledWith("/kmate/drill/variants", expect.objectContaining({ domain: "listening", start: 7, end: 7 })));
    expect(await screen.findByTestId("drill-flow")).toBeTruthy();
  });

  it("an address that is not a valid range just shows the settings", async () => {
    withWeak({});
    render(<MemoryRouter initialEntries={["/topik-hub/smart-drill?domain=reading&start=40&end=3"]}><SmartDrill /></MemoryRouter>);
    expect(await screen.findByRole("button", { name: /Start Smart Practice/ })).toBeTruthy();
    expect(API.post).not.toHaveBeenCalledWith("/kmate/drill/variants", expect.anything());
  });
});

describe("Smart Drill: level, sets and 약한 부분", () => {
  const item = n => ({ id: `dq_${String(n).padStart(20, "0")}`, domain: "reading", number: n, typeLabel: `${n}번 · 유형`, question: `문제 ${n}`, passage: "", options: ["A) 가", "B) 나", "C) 다", "D) 라"] });
  const withWeak = weak => API.get.mockImplementation(async url => url === "/kmate/quiz/options"
    ? { data: { types: [], difficulties: [] } }
    : { data: { attempts: 3, averageScore: 40, weaknesses: [], missedNumbers: [], ...weak } });

  it("runs a range that needs more than 20 new questions as sets, and offers the next set when one is done", async () => {
    withWeak({});
    API.post.mockImplementation(async (url, body) => url === "/kmate/drill/check"
      ? { data: { correct: true, answer: "A", explanation: "…" } }
      : { data: { items: [item(body.start)], total: 1, shortage: [] } });
    render(<MemoryRouter><SmartDrill /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: /Reading/ }));
    fireEvent.change(screen.getByTestId("range-start"), { target: { value: "1" } });
    fireEvent.change(screen.getByTestId("range-end"), { target: { value: "25" } });
    expect(screen.getByTestId("set-plan").textContent).toMatch(/2 sets: Q1~20 · Q21~25/);
    fireEvent.click(screen.getByRole("button", { name: /Start Smart Practice/ }));
    await waitFor(() => expect(API.post).toHaveBeenCalledWith("/kmate/drill/variants", expect.objectContaining({ start: 1, end: 20 })));
    expect((await screen.findByTestId("drill-meta")).textContent).toMatch(/Set 1 of 2/);

    fireEvent.click(within(await screen.findByTestId("drill-item")).getByRole("button", { name: /가/ }));
    fireEvent.click(await screen.findByRole("button", { name: "결과 보기" }));
    fireEvent.click(await screen.findByTestId("next-set"));
    await waitFor(() => expect(API.post).toHaveBeenCalledWith("/kmate/drill/variants", expect.objectContaining({ start: 21, end: 25 })));
    expect((await screen.findByTestId("drill-meta")).textContent).toMatch(/Set 2 of 2/);
  });

  it("says which numbers the per-request limit left out, apart from ones the AI could not write", async () => {
    withWeak({});
    API.post.mockResolvedValue({ data: { items: [item(6)], total: 1, shortage: [7, 9], overLimit: [9], limit: 20 } });
    render(<MemoryRouter initialEntries={["/topik-hub/smart-drill?domain=reading&start=6&end=9"]}><SmartDrill /></MemoryRouter>);
    expect((await screen.findByTestId("over-limit")).textContent).toMatch(/최대 20개.*9번/);
    expect(screen.getByText(/일부 번호\(7번\)/)).toBeTruthy();
  });

  it("Level 3~4 warns when reading goes past Q38, fixes the range in one click, and is locked while a drill runs", async () => {
    withWeak({});
    API.post.mockResolvedValue({ data: { items: [item(1)], total: 1, shortage: [] } });
    render(<MemoryRouter><SmartDrill /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: /Level 3~4/ }));
    fireEvent.click(screen.getByRole("button", { name: /Reading/ }));             // the whole section, Q1~50
    expect(screen.getByTestId("level-advice").textContent).toMatch(/Q39~50/);
    fireEvent.click(screen.getByRole("button", { name: "Use Q1~38" }));
    expect(screen.getByTestId("range-end").value).toBe("38");
    expect(screen.queryByTestId("level-advice")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Start Smart Practice/ }));
    await waitFor(() => expect(API.post).toHaveBeenCalledWith("/kmate/drill/variants", expect.objectContaining({ start: 1, end: 20, difficulty: "medium" })));
    expect(within(screen.getByTestId("level-picker")).getByRole("button", { name: /Level 5~6/ }).disabled).toBe(true);
    expect(screen.getByTestId("drill-meta").textContent).toMatch(/Level 3~4/);
  });

  it("the level guide's focus range fills the section and numbers", async () => {
    withWeak({});
    render(<MemoryRouter><SmartDrill /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: /Level 3~4/ }));
    fireEvent.click(screen.getByRole("button", { name: "Focus range 듣기 Q1~30" }));
    expect(screen.getByRole("button", { name: /Listening/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("range-start").value).toBe("1");
    expect(screen.getByTestId("range-end").value).toBe("30");
  });

  it("약한 부분 holds weak types, missed numbers and past-exam points in one card", async () => {
    withWeak({
      weakTypes: [{ domain: "reading", typeKey: "r-13-15", label: "13~15번 · 문장 순서 배열", start: 13, end: 15, asked: 4, wrong: 3, accuracy: 25 }],
      missedNumbers: [{ domain: "reading", number: 13, asked: 4, wrong: 3, accuracy: 25 }],
      weaknesses: [{ source: "quiz", weakness: "피동 표현", asked: 4, wrong: 3, accuracy: 25 }, { source: "exam", skillArea: "listening", weakness: "lecture main idea", asked: 5, wrong: 4, accuracy: 20 }],
    });
    render(<MemoryRouter><SmartDrill /></MemoryRouter>);
    const card = await screen.findByTestId("weak-areas");
    await waitFor(() => expect(within(card).getByTestId("weak-types")).toBeTruthy());
    expect(within(card).getByTestId("missed-numbers")).toBeTruthy();
    expect(within(card).getByTestId("exam-points").textContent).toMatch(/기출.*lecture main idea/);
    expect(within(card).queryByText("피동 표현")).toBeNull();                    // the same mistakes as the numbers
  });
});
