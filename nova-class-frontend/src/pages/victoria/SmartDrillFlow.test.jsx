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
import { sessionKey } from "./drillSession";

const id = n => `dq_${String(n).padStart(20, "0")}`;
const item = (n, number, stage = "variants") => ({
  id: id(n), stage, domain: "reading", number, typeLabel: "13~15번 · 문장 순서 배열",
  question: `${n}번째 문제`, passage: "", options: ["A) 하나", "B) 둘", "C) 셋", "D) 넷"],
});
// the right answer of every question is A, kept by the fake server only
const graded = (body) => ({ data: { correct: body.answer === "A", answer: "A", explanation: `해설 ${body.id.slice(-2)}`, tip: "" } });

function memoryStorage() {
  const data = new Map();
  return { getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, String(v)); }, removeItem: k => { data.delete(k); }, clear: () => data.clear() };
}

let reviews;
beforeEach(() => {
  vi.stubGlobal("sessionStorage", memoryStorage());
  vi.clearAllMocks();
  reviews = 0;
  API.get.mockImplementation(async url => url === "/kmate/quiz/options"
    ? { data: { types: [], difficulties: [] } }
    : { data: { attempts: 0, averageScore: 0, weaknesses: [] } });
  API.post.mockImplementation(async (url, body) => {
    if (url === "/kmate/drill/variants") return { data: { items: [item(1, 13), item(2, 14), item(3, 15)], total: 3, shortage: [] } };
    if (url === "/kmate/drill/check") return graded(body);
    reviews += 1;
    return { data: { items: reviews === 1 ? [item(11, 14, "review"), item(12, 14, "review")] : [item(21, 14, "review")], total: 2, shortage: [], focus: [{ typeKey: "r13", label: "13~15번 · 문장 순서 배열" }] } };
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const card = n => screen.getAllByTestId("drill-item")[n];
const answer = async (n, label) => {
  fireEvent.click(within(card(n)).getByRole("button", { name: new RegExp(label) }));
  await within(card(n)).findByText(/정답이에요|정답은/);
};

async function startReading13to15() {
  render(<MemoryRouter><SmartDrill /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: /Reading/ }));
  fireEvent.change(screen.getByTestId("range-start"), { target: { value: "13" } });
  fireEvent.change(screen.getByTestId("range-end"), { target: { value: "15" } });
  fireEvent.click(screen.getByRole("button", { name: /Start Smart Practice/ }));
  await screen.findByText("※ 1번째 문제");
}

describe("Smart Drill: ① AI 변형 → ② 약점 반복 → 결과", () => {
  it("runs the whole drill: wrong types are repeated, 한 번 더 follows a wrong review answer, and the results add up", async () => {
    await startReading13to15();
    expect(screen.getByRole("heading", { name: /① AI 변형/ })).toBeTruthy();
    await answer(0, "하나");                                       // right
    await answer(1, "둘");                                         // wrong
    expect(screen.queryByTestId("drill-summary")).toBeNull();      // not every question is graded yet
    await answer(2, "하나");                                       // right

    const summary = await screen.findByTestId("drill-summary");
    expect(within(summary).getByText("AI 변형 3문제 중 2개 정답")).toBeTruthy();
    fireEvent.click(within(summary).getByRole("button", { name: "② 틀린 유형 다시 풀기" }));

    await screen.findByText("※ 11번째 문제");
    expect(API.post).toHaveBeenCalledWith("/kmate/drill/review", expect.objectContaining({
      wrongIds: [id(2)], difficulty: "hard", language: "en", excludeIds: [id(1), id(2), id(3)],
    }));
    expect(screen.getByText("13~15번 · 문장 순서 배열", { selector: "span" })).toBeTruthy();   // the type being practised
    await answer(0, "둘");                                         // wrong again
    await answer(1, "하나");
    fireEvent.click(within(await screen.findByTestId("drill-summary")).getByRole("button", { name: "한 번 더" }));

    await screen.findByText("※ 21번째 문제");
    expect(API.post).toHaveBeenLastCalledWith("/kmate/drill/review", expect.objectContaining({ wrongIds: [id(11)] }));
    expect(screen.getByRole("heading", { name: /약점 반복 \(한 번 더\)/ })).toBeTruthy();
    await answer(0, "하나");
    const last = await screen.findByTestId("drill-summary");
    expect(within(last).queryByRole("button", { name: "한 번 더" })).toBeNull();
    fireEvent.click(within(last).getByRole("button", { name: "결과 보기" }));

    const done = await screen.findByTestId("drill-done");
    // ① 3 questions, 2 right; ② 2 + 1 questions over two rounds, 1 + 1 right
    expect([...done.querySelectorAll("dl > div")].map(row => [row.querySelector("dt").textContent, row.querySelector("dd").textContent]))
      .toEqual([["1단계 · AI 변형", "3문제 중 2개 정답"], ["2단계 · 약점 반복", "3문제 중 2개 정답"]]);
    fireEvent.click(within(done).getByRole("button", { name: "다른 번호 연습하기" }));
    expect(await screen.findByRole("button", { name: /Start Smart Practice/ })).toBeTruthy();
    expect(sessionStorage.getItem(sessionKey({ domain: "reading", start: 13, end: 15, difficulty: "hard", language: "en" }))).toBeNull();
  });

  it("skips 약점 반복 when nothing was wrong", async () => {
    await startReading13to15();
    for (const n of [0, 1, 2]) await answer(n, "하나");
    const summary = await screen.findByTestId("drill-summary");
    expect(within(summary).getByText("틀린 문제가 없어 약점 반복은 건너뛰어요.")).toBeTruthy();
    expect(within(summary).queryByRole("button", { name: "② 틀린 유형 다시 풀기" })).toBeNull();
    fireEvent.click(within(summary).getByRole("button", { name: "결과 보기" }));
    expect(await screen.findByText("틀린 문제가 없어 건너뛰었어요")).toBeTruthy();
    expect(API.post).not.toHaveBeenCalledWith("/kmate/drill/review", expect.anything());
  });

  it("comes back after a reload with the same questions and the answers already graded, and 처음부터 starts over", async () => {
    await startReading13to15();
    await answer(0, "둘");
    cleanup();                                                      // the page goes away; sessionStorage stays

    await startReading13to15();
    expect(API.post.mock.calls.filter(([url]) => url === "/kmate/drill/variants")).toHaveLength(1);   // not asked again
    expect(within(card(0)).getByText("정답은 A예요")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /처음부터/ }));
    await waitFor(() => expect(API.post.mock.calls.filter(([url]) => url === "/kmate/drill/variants")).toHaveLength(2));
    await waitFor(() => expect(within(card(0)).queryByText(/정답은/)).toBeNull());
  });

  it("shows the server's message when the questions cannot be made, and tries again on request", async () => {
    let fail = true;
    API.post.mockImplementation(async url => {
      if (url === "/kmate/drill/variants" && fail) { fail = false; throw { response: { data: { error: "start and end must be numbers from 1 to 50" } } }; }
      return { data: { items: [item(1, 13)], total: 1, shortage: [14, 15] } };
    });
    render(<MemoryRouter><SmartDrill /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: /Reading/ }));
    fireEvent.click(screen.getByRole("button", { name: /Start Smart Practice/ }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/start and end must be numbers/);
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByText("※ 1번째 문제")).toBeTruthy();
    expect(screen.getByText("일부 번호(14, 15번)는 새 문제를 만들지 못했어요.")).toBeTruthy();
  });

  it("keeps repeating ② as long as an answer is wrong, and stops once every answer is right", async () => {
    API.post.mockImplementation(async (url, body) => {
      if (url === "/kmate/drill/variants") return { data: { items: [item(1, 13)], total: 1, shortage: [] } };
      if (url === "/kmate/drill/check") return graded(body);
      reviews += 1;
      return { data: { items: [item(10 + reviews, 14, "review")], total: 1, shortage: [], focus: [] } };
    });
    await startReading13to15();
    await answer(0, "둘");                                                                   // wrong in ①
    fireEvent.click(within(await screen.findByTestId("drill-summary")).getByRole("button", { name: "② 틀린 유형 다시 풀기" }));

    await screen.findByText("※ 11번째 문제");
    await answer(0, "둘");                                                                   // wrong in round 1
    fireEvent.click(within(await screen.findByTestId("drill-summary")).getByRole("button", { name: "한 번 더" }));

    await screen.findByText("※ 12번째 문제");
    await answer(0, "둘");                                                                   // wrong in round 2: one more round
    fireEvent.click(within(await screen.findByTestId("drill-summary")).getByRole("button", { name: "한 번 더" }));

    await screen.findByText("※ 13번째 문제");
    await answer(0, "하나");                                                                 // right: no more rounds
    const last = await screen.findByTestId("drill-summary");
    expect(within(last).queryByRole("button", { name: "한 번 더" })).toBeNull();
    fireEvent.click(within(last).getByRole("button", { name: "결과 보기" }));

    const done = await screen.findByTestId("drill-done");
    expect([...done.querySelectorAll("dl > div")].map(row => row.querySelector("dd").textContent))
      .toEqual(["1문제 중 0개 정답", "3문제 중 1개 정답"]);
  });
});
