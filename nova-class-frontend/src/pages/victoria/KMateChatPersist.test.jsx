// K_MATE TOPIK Tutor: leaving the page (another page, a reload) and coming back keeps the tab, the
// open chat, the unsent text, and an answer that was still arriving when the page was left.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

vi.mock("@elevenlabs/client", () => ({ Conversation: {} }));
vi.mock("../../components/Sidebar", () => ({ default: () => null }));
vi.mock("./CodeHomeworkCoach", () => ({ default: () => <div>coach-page</div> }));
vi.mock("../../LanguageContext", () => ({ useLang: () => ({ lang: "en", t: key => key }) }));
vi.mock("../../services/api", () => ({
  default: { get: vi.fn(async () => ({ data: {} })), post: vi.fn(), defaults: { baseURL: "/api" } },
  handleExpiredSession: vi.fn(async () => {}),
}));

import KMate from "./KMate";

function memoryStorage() {
  const data = new Map();
  return { getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, String(v)); }, removeItem: k => { data.delete(k); }, clear: () => data.clear() };
}
beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const savedChats = () => JSON.parse(localStorage.getItem("kmate_topik_chats_v1") || "[]");
const box = () => screen.getAllByRole("textbox").find(el => el.tagName === "TEXTAREA");

// A streamed answer that the test hands out piece by piece.
function controlledStream() {
  const pieces = [];
  let wake = null;
  const push = value => { pieces.push(value); wake?.(); };
  const reader = {
    read: () => new Promise(resolve => {
      const next = () => resolve(pieces.length ? pieces.shift() : null);
      if (pieces.length) next(); else wake = () => { wake = null; next(); };
    }),
  };
  return {
    response: { ok: true, body: { getReader: () => reader } },
    send: text => push({ done: false, value: new TextEncoder().encode(text) }),
    end: () => push({ done: true }),
  };
}

describe("K_MATE chat survives leaving the page", () => {
  it("reopens the chat that was open", () => {
    localStorage.setItem("kmate_topik_chats_v1", JSON.stringify([{ id: "c1", title: "q", updated: 1, messages: [{ role: "user", text: "Make me a TOPIK question" }, { role: "bot", text: "Here is question 1" }] }]));
    localStorage.setItem("kmate_topik_active_v1", JSON.stringify("c1"));
    render(<KMate />);
    expect(screen.getByText("Here is question 1")).toBeTruthy();
  });

  it("keeps the unsent text and the tab", () => {
    const first = render(<KMate />);
    fireEvent.change(box(), { target: { value: "half a question" } });
    first.unmount();
    render(<KMate />);
    expect(box().value).toBe("half a question");
    cleanup();

    localStorage.setItem("kmate_mode_v1", JSON.stringify("code"));
    render(<KMate />);
    expect(screen.getByText("coach-page")).toBeTruthy();
  });

  it("an answer still arriving when the page is left is saved into that chat", async () => {
    const stream = controlledStream();
    vi.stubGlobal("fetch", vi.fn(async () => stream.response));
    const first = render(<KMate />);
    fireEvent.change(box(), { target: { value: "Make me a TOPIK question" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(savedChats()[0]?.messages.some(m => m.text === "Make me a TOPIK question")).toBe(true));
    stream.send("Question 1: ");
    await screen.findByText(/Question 1:/);
    first.unmount();                                                        // left mid-answer
    stream.send("choose the right word");
    stream.end();
    await waitFor(() => expect(savedChats()[0].messages.at(-1).text).toBe("Question 1: choose the right word"));

    render(<KMate />);
    expect(screen.getByText(/choose the right word/)).toBeTruthy();
  });
});
