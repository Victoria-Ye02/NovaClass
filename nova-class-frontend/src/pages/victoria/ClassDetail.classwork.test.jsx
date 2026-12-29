// What the Classwork tab has to do, whatever it looks like: open, edit, delete, publish and sort into topics.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "../../LanguageContext";
import API from "../../services/api";
import ClassDetail from "./ClassDetail";

vi.mock("../../services/api", () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  uploadUrl: path => `/uploads/${path}`,
  materialFileUrl: id => `/materials/${id}/file`,
}));
vi.mock("../../components/Sidebar", () => ({ default: () => <div /> }));

const LESSONS = [
  { id: 31, title: "What is HTML", week: 1, file_url: "/uploads/a.pdf", file_path: "a.pdf", created_at: "2026-06-19T05:00:00Z", files: [],
    ai_resources: [{ title: "HTML in 10 minutes", url: "https://www.youtube.com/watch?v=x", thumbnail: null }] },
  { id: 32, title: "Lists and tables", week: 2, file_url: null, file_path: null, created_at: "2026-06-26T05:00:00Z", files: [], ai_resources: null },
];
const HOMEWORK = { id: 16, title: "My first page", points: 100, due_date: "2026-08-23T05:00:00Z", is_draft: 0, topic: null, turned_in_count: 3, my_submission: null };
const DRAFT = { id: 18, title: "Not ready yet", points: 50, due_date: null, is_draft: 1, topic: null, turned_in_count: 0, my_submission: null };

function openClasswork(role) {
  const answers = {
    "/classroom/classes/3": { id: 3, name: "html", my_role: role, my_id: 5 },
    "/classroom/classes/3/materials": LESSONS,
    "/classroom/classes/3/members": { teachers: [], students: [] },
    "/classroom/classes/3/assignments": [HOMEWORK, DRAFT],
    "/classroom/assignments/16": { ...HOMEWORK, files: [], submissions: [] },
    "/classroom/classes/3/stream-stats": null,
    "/classroom/classes/3/ai-tutor": null,
  };
  API.get.mockImplementation(async url => ({ data: url in answers ? answers[url] : [] }));
  render(
    <LanguageProvider>
      <MemoryRouter initialEntries={["/classroom/3?tab=classwork"]}>
        <Routes><Route path="/classroom/:id" element={<ClassDetail />} /></Routes>
      </MemoryRouter>
    </LanguageProvider>
  );
}

function memoryStorage() {
  const kept = new Map();
  return { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, String(value)), removeItem: key => kept.delete(key) };
}

const asked = url => API.get.mock.calls.some(([u]) => u === url);

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
  for (const call of ["post", "put", "patch", "delete"]) API[call].mockResolvedValue({ data: {} });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe("Classwork tab, student", () => {
  it("opens a lesson and remembers that it was read", async () => {
    openClasswork("student");
    fireEvent.click(await screen.findByText("What is HTML"));
    expect(await screen.findByText("← Back to Classwork")).toBeTruthy();
    expect(asked("/classroom/materials/31/assignments")).toBe(true);
    expect(JSON.parse(localStorage.getItem("nova_seen_mat_3"))).toEqual([31]);
  });

  it("opens an assignment and remembers that it was seen", async () => {
    openClasswork("student");
    fireEvent.click(await screen.findByText(/^My first page/));
    expect(await screen.findByText("Your work")).toBeTruthy();
    expect(asked("/classroom/assignments/16")).toBe(true);
    expect(JSON.parse(localStorage.getItem("nova_seen_assign_3"))).toEqual([16]);
  });

  it("shows no drafts and no teacher tools", async () => {
    openClasswork("student");
    await screen.findByText(/^My first page/);
    expect(screen.queryByText("Not ready yet")).toBeNull();
    for (const tool of ["⋮", "Publish", "+ Material", "+ Assignment"]) expect(screen.queryByText(tool)).toBeNull();
    for (const title of ["Set topic", "Submission stats"]) expect(screen.queryByTitle(title)).toBeNull();
    fireEvent.contextMenu(screen.getByText("What is HTML"));
    expect(screen.queryByText("Delete lesson")).toBeNull();
  });

  it("unfolds a lesson's PDF link and videos without opening the lesson", async () => {
    openClasswork("student");
    await screen.findByText("What is HTML");
    fireEvent.click(screen.getAllByTitle("Show file and videos")[0]);
    expect(screen.getByText("View PDF").closest("a").getAttribute("href")).toBe("/uploads/a.pdf");
    expect(screen.getByText("HTML in 10 minutes").closest("a").getAttribute("href")).toBe("https://www.youtube.com/watch?v=x");
    expect(screen.queryByText("← Back to Classwork")).toBeNull();
  });
});

describe("Classwork tab, teacher", () => {
  it("deletes a lesson from its menu, after a question", async () => {
    openClasswork("teacher");
    await screen.findByText("What is HTML");
    fireEvent.click(screen.getAllByText("⋮")[0]);
    fireEvent.click(screen.getByText("Delete lesson"));
    expect(API.delete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Delete"));
    await waitFor(() => expect(screen.queryByText("What is HTML")).toBeNull());
    expect(API.delete).toHaveBeenCalledWith("/classroom/materials/31");
  });

  it("edits a lesson from its menu, which a right click opens too", async () => {
    openClasswork("teacher");
    fireEvent.contextMenu(await screen.findByText("Lists and tables"));
    fireEvent.click(screen.getByText("Edit lesson"));
    expect(await screen.findByText("Save Changes")).toBeTruthy();
    expect(screen.getByDisplayValue("Lists and tables")).toBeTruthy();
  });

  it("sets the topic of an assignment", async () => {
    openClasswork("teacher");
    await screen.findByText(/^My first page/);
    fireEvent.click(screen.getAllByTitle("Set topic")[0]);
    const dialog = screen.getByText("Set Topic").parentElement;
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Basics" } });
    fireEvent.click(within(dialog).getByText("Save"));
    await waitFor(() => expect(API.patch).toHaveBeenCalledWith("/classroom/assignments/16/topic", { topic: "Basics" }));
    expect(await screen.findByText(/Basics/)).toBeTruthy();
  });

  it("sets the topic of a lesson", async () => {
    openClasswork("teacher");
    await screen.findByText("What is HTML");
    fireEvent.click(screen.getAllByTitle("Set topic")[2]);
    const dialog = screen.getByText("Set Topic").parentElement;
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Start here" } });
    fireEvent.click(within(dialog).getByText("Save"));
    await waitFor(() => expect(API.patch).toHaveBeenCalledWith("/classroom/materials/31/topic", { topic: "Start here" }));
    expect(await screen.findByText(/Start here/)).toBeTruthy();
  });

  it("publishes a draft and shows who turned in", async () => {
    openClasswork("teacher");
    await screen.findByText("Not ready yet");
    fireEvent.click(screen.getByText("Publish"));
    await waitFor(() => expect(API.patch).toHaveBeenCalledWith("/classroom/assignments/18/draft", { is_draft: false }));
    await waitFor(() => expect(screen.queryByText("Publish")).toBeNull());
    fireEvent.click(screen.getAllByTitle("Submission stats")[0]);
    await waitFor(() => expect(asked("/classroom/assignments/16/submission-stats")).toBe(true));
  });

  it("opens the teacher's page of an assignment, and the forms for new work", async () => {
    openClasswork("teacher");
    fireEvent.click(await screen.findByText(/^My first page/));
    await waitFor(() => expect(asked("/classroom/assignments/16")).toBe(true));
    expect(screen.queryByText("Your work")).toBeNull();
    cleanup();
    openClasswork("teacher");
    fireEvent.click(await screen.findByText("+ Material"));
    expect(screen.getByText("Create material")).toBeTruthy();
    cleanup();
    openClasswork("teacher");
    fireEvent.click(await screen.findByText("+ Assignment"));
    expect(screen.getByText("Create assignment")).toBeTruthy();
  });
});
