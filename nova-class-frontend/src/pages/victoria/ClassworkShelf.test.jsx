import { useState } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "../../LanguageContext";
import ClassworkShelf from "./ClassworkShelf";

vi.mock("../../services/api", () => ({ uploadUrl: path => `/uploads/${path}` }));

const lesson = (id, more = {}) => ({ id, title: `Lesson ${id}`, week: 1, file_url: `/uploads/${id}.pdf`, file_path: `${id}.pdf`, created_at: "2026-06-19T05:00:00Z", files: [], ai_resources: null, ...more });
const homework = (id, more = {}) => ({ id, title: `Homework ${id}`, points: 100, due_date: "2026-08-23T05:00:00Z", is_draft: 0, topic: null, my_submission: null, turned_in_count: 0, ...more });

function show({ lang = "en", filter: startFilter = "all", ...props } = {}) {
  vi.stubGlobal("localStorage", { getItem: key => (key === "nova_lang" ? lang : null), setItem() {}, removeItem() {} });
  const on = Object.fromEntries(["onOpenAssignment", "onOpenLesson", "onLessonMenu", "onSetTopic", "onStats", "onPublish"].map(name => [name, vi.fn()]));
  function Page(changed) {
    const [filter, setFilter] = useState(startFilter);
    return (
      <LanguageProvider>
        <ClassworkShelf assignments={[]} lessons={[]} ready isTeacher={false} seenAssignIds={new Set()} seenLessonIds={new Set()}
          filter={filter} onFilter={setFilter} {...on} {...props} {...changed} />
      </LanguageProvider>
    );
  }
  const { rerender } = render(<Page />);
  return { ...on, change: changed => rerender(<Page {...changed} />) };
}

const card = title => screen.getByText(title).closest("[data-card]");
const titles = () => screen.queryAllByRole("heading", { level: 3 }).map(h => h.textContent);
const pills = () => within(screen.getByRole("group")).getAllByRole("button").map(b => `${b.textContent}${b.getAttribute("aria-pressed") === "true" ? "*" : ""}`);

beforeEach(() => { vi.useFakeTimers({ now: new Date("2026-08-20T03:00:00Z"), toFake: ["Date"] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("Classwork cards of a student", () => {
  it("tells finished, open and late homework apart", () => {
    show({ assignments: [
      homework(1, { my_submission: { status: "turned_in" }, due_date: "2026-08-10T05:00:00Z" }),
      homework(2),
      homework(3, { due_date: "2026-08-10T05:00:00Z", points: 50 }),
    ] });
    expect(card("Homework 1").textContent).toBe("AssignmentFinishedHomework 1100 pts · Due Aug 10");
    expect(card("Homework 1").dataset.card).toBe("done");
    expect(card("Homework 2").textContent).toBe("AssignmentNEWPendingHomework 2100 pts · Due Aug 23");
    expect(card("Homework 2").dataset.card).toBe("pending");
    expect(card("Homework 3").textContent).toBe("AssignmentNEWPendingHomework 350 pts · Due Aug 10");
    expect(card("Homework 3").dataset.card).toBe("overdue");
  });

  it("writes the year of a due date only when it is another year, and says when there is none", () => {
    show({ assignments: [homework(1, { due_date: "2027-01-05T05:00:00Z" }), homework(2, { due_date: null, points: null })], seenAssignIds: new Set([1, 2]) });
    expect(card("Homework 1").textContent).toContain("Due Jan 5, 2027");
    expect(card("Homework 2").textContent).toBe("AssignmentPendingHomework 2No due date");
  });

  it("tells new and read lessons apart, by week", () => {
    show({ lessons: [lesson(5, { week: 2 }), lesson(4)], seenLessonIds: new Set([4]) });
    expect(titles()).toEqual(["Lesson 4", "Lesson 5"]);
    expect(card("Lesson 4").textContent).toBe("Week 1 · LessonReadLesson 4PDF · Jun 19, 2026");
    expect(card("Lesson 4").dataset.card).toBe("read");
    expect(card("Lesson 5").textContent).toBe("Week 2 · LessonNEWLesson 5PDF · Jun 19, 2026");
    expect(card("Lesson 5").dataset.card).toBe("new");
  });

  it("names the kind of file, also of an extra file, and nothing when there is none", () => {
    show({ lessons: [
      lesson(1, { file_url: "/uploads/a.PPTX" }),
      lesson(2, { file_url: null, file_path: null, files: [{ id: 9, file_name: "photo.jpg" }] }),
      lesson(3, { file_url: null, file_path: null, week: null }),
    ] });
    expect(card("Lesson 1").textContent).toContain("PowerPoint · Jun 19, 2026");
    expect(card("Lesson 2").textContent).toContain("Image · Jun 19, 2026");
    expect(card("Lesson 3").textContent).toBe("Week 1 · LessonNEWLesson 3Jun 19, 2026");
  });

  it("hides drafts, also from the filter", () => {
    show({ assignments: [homework(1, { is_draft: 1 })], lessons: [lesson(4)] });
    expect(titles()).toEqual(["Lesson 4"]);
    expect(pills()).toEqual(["All*", "Lessons"]);
  });

  it("opens a card with one click or from the keyboard", () => {
    const on = show({ assignments: [homework(1)], lessons: [lesson(4)] });
    fireEvent.click(card("Homework 1"));
    expect(on.onOpenAssignment.mock.calls).toEqual([[expect.objectContaining({ id: 1 })]]);
    fireEvent.click(screen.getByRole("button", { name: "Lesson 4" }));
    expect(on.onOpenLesson.mock.calls).toEqual([[expect.objectContaining({ id: 4 })]]);
  });

  it("unfolds the file and the videos of a lesson in its card", () => {
    const on = show({ lessons: [
      lesson(4, { ai_resources: [{ title: "In 10 minutes", url: "https://www.youtube.com/watch?v=x", thumbnail: null }] }),
      lesson(5, { file_url: null, file_path: null, ai_resources: [] }),
    ] });
    expect(within(card("Lesson 5")).queryByRole("button", { expanded: false })).toBeNull();
    const more = within(card("Lesson 4")).getByRole("button", { expanded: false });
    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("link", { name: "View PDF" }).getAttribute("href")).toBe("/uploads/4.pdf");
    expect(screen.getByRole("link", { name: /In 10 minutes/ }).getAttribute("href")).toBe("https://www.youtube.com/watch?v=x");
    fireEvent.click(screen.getByRole("link", { name: "View PDF" }));
    fireEvent.click(more);
    expect(screen.queryByRole("link", { name: "View PDF" })).toBeNull();
    expect(on.onOpenLesson).not.toHaveBeenCalled();
  });
});

describe("Classwork filter", () => {
  it("shows all, only homework or only lessons", () => {
    show({ assignments: [homework(1)], lessons: [lesson(4)] });
    expect(pills()).toEqual(["All*", "Assignments", "Lessons"]);
    expect(titles()).toEqual(["Homework 1", "Lesson 4"]);
    fireEvent.click(screen.getByRole("button", { name: "Assignments" }));
    expect(titles()).toEqual(["Homework 1"]);
    fireEvent.click(screen.getByRole("button", { name: "Lessons" }));
    expect(titles()).toEqual(["Lesson 4"]);
    expect(pills()).toEqual(["All", "Assignments", "Lessons*"]);
  });

  it("leaves out a kind that the class does not have", () => {
    const { change } = show({ assignments: [], lessons: [lesson(4)] });
    expect(pills()).toEqual(["All*", "Lessons"]);
    change({ assignments: [homework(1)], lessons: [] });
    expect(pills()).toEqual(["All*", "Assignments"]);
  });

  it("goes back to all when the last card of the chosen kind is deleted", () => {
    const { change } = show({ assignments: [homework(1)], lessons: [lesson(4)], filter: "lessons" });
    expect(titles()).toEqual(["Lesson 4"]);
    change({ lessons: [] });
    expect(pills()).toEqual(["All*", "Assignments"]);
    expect(titles()).toEqual(["Homework 1"]);
  });

  it("says that nothing is posted, but not before everything has been loaded", () => {
    const { change } = show({ ready: false });
    expect(screen.queryByText("No classwork posted yet.")).toBeNull();
    change({ ready: true });
    expect(screen.getByText("No classwork posted yet.")).toBeTruthy();
    expect(screen.queryByRole("group")).toBeNull();
  });
});

describe("Classwork cards of a teacher", () => {
  it("shows open, closed and draft homework with the number of students who turned in", () => {
    show({ isTeacher: true, seenAssignIds: new Set([1, 2, 3]), assignments: [
      homework(1, { turned_in_count: 3 }), homework(2, { due_date: "2026-08-10T05:00:00Z" }), homework(3, { is_draft: 1, due_date: null }),
    ] });
    expect(card("Homework 1").textContent).toContain("In Progress");
    expect(card("Homework 1").textContent).toContain("100 pts · Due Aug 23 · 3 turned in");
    expect(card("Homework 2").textContent).toContain("Finished");
    expect(card("Homework 3").textContent).toBe("AssignmentDRAFTHomework 3100 pts · No due datePublish");
    expect(card("Homework 3").dataset.card).toBe("draft");
  });

  it("uses the tools of a card without opening it", () => {
    const on = show({ isTeacher: true, assignments: [homework(1), homework(2, { is_draft: 1 })], lessons: [lesson(4)] });
    fireEvent.click(within(card("Homework 1")).getByTitle("Set topic"));
    fireEvent.click(within(card("Homework 1")).getByTitle("Submission stats"));
    fireEvent.click(within(card("Homework 2")).getByRole("button", { name: "Publish" }));
    fireEvent.click(within(card("Lesson 4")).getByTitle("Set topic"));
    expect(within(card("Homework 1")).queryByRole("button", { name: "Publish" })).toBeNull();
    expect(on.onSetTopic.mock.calls.map(([kind, item]) => [kind, item.id])).toEqual([["assignment", 1], ["material", 4]]);
    expect(on.onStats).toHaveBeenCalledWith(1);
    expect(on.onPublish).toHaveBeenCalledWith(2);
    expect(on.onOpenAssignment).not.toHaveBeenCalled();
    expect(on.onOpenLesson).not.toHaveBeenCalled();
  });

  it("opens the lesson menu from its button and with a right click, inside the window", () => {
    const on = show({ isTeacher: true, lessons: [lesson(4)] });
    fireEvent.click(within(card("Lesson 4")).getByRole("button", { name: "Lesson options" }));
    fireEvent.contextMenu(card("Lesson 4"), { clientX: 5000, clientY: 40 });
    expect(on.onLessonMenu.mock.calls.map(([id]) => id)).toEqual([4, 4]);
    for (const [, x] of on.onLessonMenu.mock.calls) { expect(x).toBeGreaterThanOrEqual(8); expect(x).toBeLessThanOrEqual(window.innerWidth - 184); }
    expect(on.onOpenLesson).not.toHaveBeenCalled();
  });

  it("keeps cards of one topic together and names the topic", () => {
    show({ isTeacher: true, assignments: [homework(1, { topic: "Basics" }), homework(2), homework(3, { topic: "Basics" })], lessons: [lesson(4, { topic: "Start" })] });
    expect(titles()).toEqual(["Homework 1", "Homework 3", "Homework 2", "Lesson 4"]);
    expect(card("Homework 3").textContent).toContain("Assignment · Basics");
    expect(card("Lesson 4").textContent).toContain("Week 1 · Lesson · Start");
    expect(screen.getByTitle("Week 1 · Lesson · Start")).toBeTruthy(); // a long one is cut off in the card
  });
});

describe("Classwork cards in every language", () => {
  it.each([
    ["ko", ["전체*", "과제", "강의"], "과제미제출Homework 1100점 · 8월 23일 마감", "1주차 · 강의읽음Lesson 4PDF · 2026년 6월 19일"],
    ["my", ["အားလုံး*", "အိမ်စာ", "သင်ခန်းစာ"], "အိမ်စာမတင်ရသေးHomework 1အမှတ် 100 · နောက်ဆုံးရက် Aug 23", "အပတ် 1 · သင်ခန်းစာဖတ်ပြီးLesson 4PDF · Jun 19, 2026"],
    ["vi", ["Tất cả*", "Bài tập", "Bài học"], "Bài tậpChưa nộpHomework 1100 điểm · Hạn 23 thg 8", "Tuần 1 · Bài họcĐã đọcLesson 4PDF · 19 thg 6, 2026"],
  ])("%s", (lang, expectedPills, homeworkText, lessonText) => {
    show({ lang, assignments: [homework(1)], lessons: [lesson(4)], seenAssignIds: new Set([1]), seenLessonIds: new Set([4]) });
    expect(pills()).toEqual(expectedPills);
    expect(card("Homework 1").textContent).toBe(homeworkText);
    expect(card("Lesson 4").textContent).toBe(lessonText);
  });

  it("translates the empty page too", () => {
    const texts = ["en", "ko", "my", "vi"].map(lang => { show({ lang }); const text = screen.getByTestId("classwork-empty").textContent; cleanup(); return text; });
    expect(new Set(texts).size).toBe(4);
  });
});
