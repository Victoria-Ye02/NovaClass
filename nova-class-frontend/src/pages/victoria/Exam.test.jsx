import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import API from "../../services/api";
import { MemoryRouter } from "react-router-dom";
import Exam from "./Exam";
import { SESSION_KEY } from "./examSession";

vi.mock("../../services/api", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock("../../components/Sidebar", () => ({ default: () => <div data-testid="sidebar" /> }));

const questions = [
  { id: "r1", question_number: 1, points: 2, prompt: "① 가 ② 나 ③ 다 ④ 라" },
  { id: "r2", question_number: 2, points: 2, prompt: "① 가 ② 나 ③ 다 ④ 라" },
];

function savePart({ answers = { r1: 2 }, secondsLeft = 600 } = {}) {
  localStorage.setItem(SESSION_KEY, JSON.stringify({
    v: 1, section: "reading", examId: "exam-7", listeningRound: null,
    sectionData: { question_count: 2, total_points: 4, questions }, answers, deadline: Date.now() + secondsLeft * 1000,
  }));
}

// A fresh in-memory localStorage per test (Node's own global one lacks clear() and outlives the test).
function memoryStorage() {
  const data = new Map();
  return {
    getItem: k => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { data.set(k, String(v)); },
    removeItem: k => { data.delete(k); },
    clear: () => data.clear(),
  };
}

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
  vi.clearAllMocks();
  API.get.mockRejectedValue(new Error("no study plan in this test"));   // the silent analytics refresh after a submit
  API.post.mockResolvedValue({ data: { sections: [{ section: "reading", total_score: 2, max_score: 4, total_questions: 2, question_reviews: [] }], warnings: [] } });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a mock exam part left running", () => {
  it("comes back on the same questions with the saved answers and the answer sheet", () => {
    savePart();
    render(<MemoryRouter><Exam /></MemoryRouter>);
    expect(screen.getByText("1/2 answered")).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Answer sheet" })).toBeTruthy();
    expect(screen.getByLabelText("Question 1, answered")).toBeTruthy();
    expect(screen.getByLabelText("Question 2, not answered")).toBeTruthy();
  });

  it("asks before submitting with unanswered questions, and submits only when confirmed", async () => {
    savePart();
    render(<MemoryRouter><Exam /></MemoryRouter>);
    fireEvent.click(screen.getAllByRole("button", { name: /Submit Answers/ })[0]);
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(screen.getByText("Submit with 1 unanswered?")).toBeTruthy();
    expect(API.post).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Keep answering" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();

    fireEvent.click(screen.getAllByRole("button", { name: /Submit Answers/ })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Submit anyway" }));
    await waitFor(() => expect(API.post).toHaveBeenCalledWith("/topik/exam/submit", expect.objectContaining({
      exam_id: "exam-7",
      reading_answers: [{ question_id: "r1", question_number: 1, selected_option: 2 }],
      reading_unanswered_ids: ["r2"],
    })));
    await waitFor(() => expect(localStorage.getItem(SESSION_KEY)).toBeNull());
  });

  it("submits straight away, without asking, when its time ran out while the page was closed", async () => {
    savePart({ secondsLeft: -5 });
    render(<MemoryRouter><Exam /></MemoryRouter>);
    await waitFor(() => expect(API.post).toHaveBeenCalledWith("/topik/exam/submit", expect.objectContaining({ exam_id: "exam-7" })));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("is forgotten when the student leaves the part", () => {
    savePart();
    render(<MemoryRouter><Exam /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Leave this part" }));
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });
});
