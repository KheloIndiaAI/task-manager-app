import { beforeEach, expect, it, vi } from "vitest";
import { GroqError, extractTasks } from "./groq";
import { findTasksInNote, reviewNote } from "./note-actions";
import { createNote, getNote, listTasks } from "./storage";
import type { Suggestion } from "./types";

vi.mock("./groq", async (original) => ({ ...(await original<typeof import("./groq")>()), extractTasks: vi.fn() }));

const suggestion: Suggestion = {
  id: "s1",
  title: "Call Ravi",
  description: "",
  dueDate: null,
  priority: "high",
  urgency: "low",
  owners: [],
  sourceQuote: "call Ravi",
  reason: "Blocks the site",
};
const note = (suggestions: Suggestion[] = []) =>
  createNote({
    transcript: "I need to call Ravi",
    summary: "",
    source: "typed",
    status: "review",
    error: null,
    suggestions,
    taskIds: [],
    engagementIds: [],
  });

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("saves suggestions for review without creating tasks", async () => {
  vi.mocked(extractTasks).mockResolvedValue({ summary: "A call.", suggestions: [suggestion], engagements: [] });
  const before = (await listTasks()).length;
  const result = await findTasksInNote(await note());
  expect(result.note).toMatchObject({ status: "review", suggestions: [suggestion] });
  expect(await listTasks()).toHaveLength(before);
});

it("keeps the note and says so when the AI fails", async () => {
  vi.mocked(extractTasks).mockRejectedValue(new GroqError("Free limit reached."));
  const failed = await findTasksInNote(await note());
  expect(failed.note).toMatchObject({ status: "failed", error: "Free limit reached.", transcript: "I need to call Ravi" });
  expect(failed.engagements).toEqual([]);
});

it("adds engagements straight to the sheet, with no review step", async () => {
  vi.mocked(extractTasks).mockResolvedValue({
    summary: "A meeting.",
    suggestions: [],
    engagements: [
      { date: "2026-06-20", time: "10:00 AM", subject: "Review meeting", venue: "VC", tone: "normal", sourceQuote: null },
    ],
  });
  const result = await findTasksInNote(await note());
  expect(result.note).toMatchObject({ status: "sorted" });
  expect(result.engagements).toMatchObject([{ subject: "Review meeting", venue: "VC" }]);
  expect(result.note?.engagementIds).toEqual([result.engagements[0].id]);
});

it("adds only accepted suggestions, once, with the edits made", async () => {
  const saved = await note([suggestion, { ...suggestion, id: "s2", title: "Skip me" }]);
  const shared = { urgency: "low" as const, owners: [] };
  const accepted = [
    { ...shared, id: "s1", title: "Ring Ravi", dueDate: "2026-06-20", priority: "high" as const },
    { ...shared, id: "unknown", title: "Made up", dueDate: null, priority: "low" as const },
  ];
  const first = await reviewNote(saved.id, accepted);
  expect(first?.tasks).toHaveLength(1);
  expect(first?.tasks[0]).toMatchObject({ title: "Ring Ravi", dueDate: "2026-06-20", noteId: saved.id });
  expect((await reviewNote(saved.id, accepted))?.tasks).toHaveLength(0);
  expect((await getNote(saved.id))?.taskIds).toEqual([first!.tasks[0].id]);
});
