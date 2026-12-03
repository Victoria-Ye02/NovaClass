import { describe, it, expect, vi, beforeEach } from "vitest";
import { countChars, lengthStatus, layoutCells, caretCell } from "./wongojiLayout";

vi.mock("../../../services/api", () => ({
  default: { get: vi.fn(), post: vi.fn() },
  API_ORIGIN: "http://api.test",
}));
import API from "../../../services/api";
import { loadWritingQuestions, requestCoach } from "./writingApi";

const texts = rows => rows.map(row => row.map(cell => cell.text));

describe("원고지 counting", () => {
  it("counts spaces but not line breaks, like TOPIK does", () => {
    expect(countChars("가 나\n다")).toBe(4);
  });

  it("says whether the length is empty, short, in range or long", () => {
    expect(lengthStatus(0, 200, 300)).toBe("empty");
    expect(lengthStatus(150, 200, 300)).toBe("short");
    expect(lengthStatus(250, 200, 300)).toBe("ok");
    expect(lengthStatus(301, 200, 300)).toBe("long");
  });
});

describe("원고지 layout", () => {
  it("starts each paragraph with an empty indent cell", () => {
    const rows = layoutCells("가나\n다");
    expect(texts(rows)).toEqual([["", "가", "나"], ["", "다"]]);
    expect(rows[0][0].indent).toBe(true);
  });

  it("puts digits two to a cell", () => {
    expect(texts(layoutCells("2019년"))[0]).toEqual(["", "20", "19", "년"]);
  });

  it("drops a space that would open a line and moves line-opening punctuation onto the line above", () => {
    const full = "가".repeat(19);                     // fills a row together with the indent cell
    expect(texts(layoutCells(`${full} 나`))).toEqual([["", ...full], ["나"]]);
    const rows = texts(layoutCells(`${full}.`));
    expect(rows).toHaveLength(1);
    expect(rows[0].at(-1)).toBe("가.");
  });

  it("shows nothing for an empty answer", () => {
    expect(layoutCells("")).toEqual([]);
  });

  it("places the caret before the cell that holds the next character", () => {
    const rows = layoutCells("가나다");
    expect(caretCell(rows, 1)).toEqual({ row: 0, col: 2 });
  });
});

describe("writing API calls", () => {
  beforeEach(() => vi.clearAllMocks());

  it("turns a chart figure path into a full URL on the API server", async () => {
    API.get.mockResolvedValue({ data: { items: [
      { id: "w102_51", number: 51 },
      { id: "w102_53", number: 53, imageUrl: "/topik/writing/102/images/w102_53.png" },
    ] } });
    const items = await loadWritingQuestions();
    expect(API.get).toHaveBeenCalledWith("/topik/writing/questions");
    expect(items[0].imageUrl).toBeUndefined();
    expect(items[1].imageUrl).toBe("http://api.test/api/topik/writing/102/images/w102_53.png");
  });

  it("sends one coaching step and returns the result", async () => {
    API.post.mockResolvedValue({ data: { stage: "hint" } });
    const result = await requestCoach("w102_51", "hint", { answers: { a: "가", b: "" } }, "my");
    expect(API.post).toHaveBeenCalledWith("/topik/writing/w102_51/coach", { stage: "hint", language: "my", answers: { a: "가", b: "" } });
    expect(result).toEqual({ stage: "hint" });
  });

  it("returns the server's message, or a connection message, instead of throwing", async () => {
    API.post.mockRejectedValueOnce({ response: { data: { error: "OPENAI_API_KEY가 필요합니다." } } });
    expect(await requestCoach("w102_51", "hint", {}, "ko")).toEqual({ error: "OPENAI_API_KEY가 필요합니다." });
    API.post.mockRejectedValueOnce(new Error("Network Error"));
    expect(await requestCoach("w102_51", "hint", {}, "ko")).toEqual({ error: "AI 코치 서버에 연결하지 못했습니다." });
  });
});
