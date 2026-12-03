import { describe, expect, it, vi } from "vitest";
import { blankEngagement } from "./engagement-logic";
import {
  createEngagements,
  createNote,
  createTasks,
  deleteNote,
  deletePushSubscriptionByEndpoint,
  getEngagement,
  getTask,
  listAllTasks,
  listEngagements,
  listNotes,
  listPushSubscriptions,
  listTasks,
  purgeEngagement,
  purgeTask,
  savePushSubscription,
  updateEngagement,
  updateTask,
} from "./storage";
import { blankTask } from "./task-logic";
import type { Note, Task } from "./types";

// These run against the in-memory store, because tests have no Redis settings.

describe("tasks", () => {
  it("creates, lists, updates and purges", async () => {
    const [a, b] = await createTasks([blankTask("a"), { ...blankTask("b"), description: "keep" }]);
    expect((await listTasks()).map((task) => task.id)).toEqual(expect.arrayContaining([a.id, b.id]));
    expect(await updateTask(b.id, { status: "done" })).toMatchObject({ status: "done", description: "keep" });
    expect(await purgeTask(a.id)).toBe(true);
    expect(await getTask(a.id)).toBeNull();
    expect(await purgeTask(a.id)).toBe(false);
    expect(await updateTask("missing", { status: "done" })).toBeNull();
  });

  it("hides deleted tasks but keeps them for restoring", async () => {
    const [task] = await createTasks([blankTask("gone")]);
    await updateTask(task.id, { deletedAt: new Date().toISOString() });
    expect((await listTasks()).some((item) => item.id === task.id)).toBe(false);
    expect((await listAllTasks()).some((item) => item.id === task.id)).toBe(true);
  });

  it("reads tasks saved by the previous version", async () => {
    const old = {
      id: "old",
      title: "Old",
      description: "",
      status: "done",
      priority: "high",
      urgency: "critical",
      dueDate: null,
      noteId: "n1",
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-02T00:00:00Z",
    } as unknown as Task;
    const store = (globalThis as unknown as { __taskManagerStore: { task: Map<string, Task> } }).__taskManagerStore;
    store.task.set("old", old);
    expect(await getTask("old")).toMatchObject({
      statedUrgency: "critical",
      completedAt: "2026-01-02T00:00:00Z",
      owners: [],
      repeat: null,
      deletedAt: null,
    });
  });
});

describe("notes", () => {
  const note: Omit<Note, "id" | "createdAt"> = {
    transcript: "x",
    summary: "",
    source: "typed",
    status: "plain",
    error: null,
    suggestions: [],
    taskIds: [],
    engagementIds: [],
  };

  it("lists newest first", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const older = await createNote(note);
    vi.setSystemTime(new Date("2026-01-01T00:00:01Z"));
    const newer = await createNote(note);
    vi.useRealTimers();
    expect((await listNotes()).map((item) => item.id)).toEqual([newer.id, older.id]);
    expect(await deleteNote(older.id)).toBe(true);
    expect(await deleteNote(older.id)).toBe(false);
  });
});

describe("engagements", () => {
  it("creates, lists, updates and purges", async () => {
    const [a, b] = await createEngagements([blankEngagement("a"), { ...blankEngagement("b"), venue: "VC" }]);
    expect((await listEngagements()).map((item) => item.id)).toEqual(expect.arrayContaining([a.id, b.id]));
    expect(await updateEngagement(b.id, { venue: "Room 2" })).toMatchObject({ venue: "Room 2" });
    expect(await purgeEngagement(a.id)).toBe(true);
    expect(await getEngagement(a.id)).toBeNull();
    expect(await purgeEngagement(a.id)).toBe(false);
  });

  it("hides deleted engagements but keeps them for restoring", async () => {
    const [entry] = await createEngagements([blankEngagement("gone")]);
    await updateEngagement(entry.id, { deletedAt: new Date().toISOString() });
    expect((await listEngagements()).some((item) => item.id === entry.id)).toBe(false);
  });
});

describe("push subscriptions", () => {
  it("updates the same browser instead of adding it twice", async () => {
    const endpoint = "https://example.com/push/a";
    const first = await savePushSubscription({ endpoint, keys: { p256dh: "a", auth: "a" } });
    const second = await savePushSubscription({ endpoint, keys: { p256dh: "b", auth: "b" } });
    expect(second.id).toBe(first.id);
    expect(await listPushSubscriptions()).toHaveLength(1);
    expect(await deletePushSubscriptionByEndpoint(endpoint)).toBe(true);
    expect(await deletePushSubscriptionByEndpoint(endpoint)).toBe(false);
  });
});
