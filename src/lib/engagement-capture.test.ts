import { expect, it, vi } from "vitest";
import { addFromText } from "./engagement-capture";
import { extractTasks, GroqError } from "./groq";
import { listAllTasks, listEngagements } from "./storage";

vi.mock("./groq", async (original) => ({ ...(await original<typeof import("./groq")>()), extractTasks: vi.fn() }));

const draft = {
  date: "2026-12-09",
  time: "04:00 PM",
  subject: "Meeting with ED Finance",
  venue: "Shastri Bhawan",
  tone: "normal" as const,
  sourceQuote: "ED Finance at 4",
};

it("adds what it finds straight to the sheet, and keeps nothing else", async () => {
  vi.mocked(extractTasks).mockResolvedValue({
    summary: "A meeting and a to-do.",
    suggestions: [
      { id: "s1", title: "Send the agenda", description: "", dueDate: null, priority: "low", urgency: "low", owners: [], sourceQuote: null, reason: null },
    ],
    engagements: [draft],
  });
  const tasks = (await listAllTasks()).length;
  const added = await addFromText("ED Finance at 4 on the 9th, Shastri Bhawan. Send the agenda.");
  expect(added).toHaveLength(1);
  expect(added[0]).toMatchObject({ ...draft, noteId: null, deletedAt: null });
  expect((await listEngagements()).some((entry) => entry.id === added[0].id)).toBe(true);
  expect((await listAllTasks()).length).toBe(tasks);
});

it("adds nothing when there is nothing to add", async () => {
  vi.mocked(extractTasks).mockResolvedValue({ summary: "", suggestions: [], engagements: [] });
  expect(await addFromText("Buy milk")).toEqual([]);
});

it("passes on the AI's own explanation of a failure", async () => {
  vi.mocked(extractTasks).mockRejectedValue(new GroqError("The AI is busy. Try again in a minute."));
  await expect(addFromText("Meeting at 4")).rejects.toThrow("The AI is busy");
});
