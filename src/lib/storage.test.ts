import { describe, expect, it, vi } from "vitest";
import {
  createNote,
  createTask,
  createTasks,
  deleteNote,
  deletePushSubscriptionByEndpoint,
  deleteTask,
  getTask,
  listNotes,
  listPushSubscriptions,
  listTasks,
  savePushSubscription,
  updateTask,
} from "./storage";

// These exercise the in-memory fallback (no UPSTASH_REDIS_REST_URL/KV_REST_API_URL
// in the test environment), which mirrors the same code paths the Redis-backed
// store uses. Each test creates and cleans up its own data since the fallback
// store is a shared singleton across tests in this file.

describe("tasks", () => {
  it("creates and retrieves a task", async () => {
    const task = await createTask({
      title: "storage-test: single",
      description: "",
      status: "todo",
      priority: "medium",
      urgency: "low",
      dueDate: null,
      noteId: null,
    });
    expect(task.id).toBeTruthy();
    expect((await getTask(task.id))?.title).toBe("storage-test: single");
    await deleteTask(task.id);
  });

  it("creates multiple tasks in one call and all are listed", async () => {
    const tasks = await createTasks([
      { title: "storage-test: bulk-a", description: "", status: "todo", priority: "low", urgency: "low", dueDate: null, noteId: null },
      { title: "storage-test: bulk-b", description: "", status: "todo", priority: "low", urgency: "low", dueDate: null, noteId: null },
      { title: "storage-test: bulk-c", description: "", status: "todo", priority: "low", urgency: "low", dueDate: null, noteId: null },
    ]);
    expect(tasks).toHaveLength(3);
    const all = await listTasks();
    const titles = new Set(all.map((t) => t.title));
    for (const t of tasks) {
      expect(titles.has(t.title)).toBe(true);
      await deleteTask(t.id);
    }
  });

  it("createTasks with an empty array returns an empty array", async () => {
    expect(await createTasks([])).toEqual([]);
  });

  it("updates only the patched fields", async () => {
    const task = await createTask({
      title: "storage-test: update",
      description: "original",
      status: "todo",
      priority: "low",
      urgency: "low",
      dueDate: null,
      noteId: null,
    });
    const updated = await updateTask(task.id, { status: "done" });
    expect(updated?.status).toBe("done");
    expect(updated?.description).toBe("original");
    await deleteTask(task.id);
  });

  it("updateTask returns null for a nonexistent id", async () => {
    expect(await updateTask("does-not-exist", { status: "done" })).toBeNull();
  });

  it("deletes a task and it no longer appears in the list", async () => {
    const task = await createTask({
      title: "storage-test: delete",
      description: "",
      status: "todo",
      priority: "low",
      urgency: "low",
      dueDate: null,
      noteId: null,
    });
    expect(await deleteTask(task.id)).toBe(true);
    expect(await getTask(task.id)).toBeUndefined();
  });

  it("deleteTask returns false for a nonexistent id", async () => {
    expect(await deleteTask("does-not-exist")).toBe(false);
  });
});

describe("notes", () => {
  it("creates a note and lists it newest-first", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    const older = await createNote({
      transcript: "storage-test: older",
      summary: "older",
      audioUrl: null,
      source: "typed",
      taskIds: [],
    });
    vi.setSystemTime(new Date("2026-01-01T00:00:01.000Z"));
    const newer = await createNote({
      transcript: "storage-test: newer",
      summary: "newer",
      audioUrl: null,
      source: "typed",
      taskIds: [],
    });
    vi.useRealTimers();

    const notes = await listNotes();
    const olderIdx = notes.findIndex((n) => n.id === older.id);
    const newerIdx = notes.findIndex((n) => n.id === newer.id);
    expect(newerIdx).toBeLessThan(olderIdx);
    await deleteNote(older.id);
    await deleteNote(newer.id);
  });

  it("honors a caller-supplied id", async () => {
    const note = await createNote({
      id: "storage-test-fixed-id",
      transcript: "x",
      summary: "x",
      audioUrl: null,
      source: "typed",
      taskIds: [],
    });
    expect(note.id).toBe("storage-test-fixed-id");
    await deleteNote(note.id);
  });

  it("deleteNote returns false for a nonexistent id", async () => {
    expect(await deleteNote("does-not-exist")).toBe(false);
  });
});

describe("push subscriptions", () => {
  it("saves and lists a subscription", async () => {
    const sub = await savePushSubscription({
      endpoint: "https://example.com/push/storage-test-a",
      keys: { p256dh: "p256dh-value", auth: "auth-value" },
    });
    const subs = await listPushSubscriptions();
    expect(subs.some((s) => s.id === sub.id)).toBe(true);
    await deletePushSubscriptionByEndpoint(sub.endpoint);
  });

  it("re-subscribing the same endpoint updates rather than duplicates", async () => {
    const endpoint = "https://example.com/push/storage-test-b";
    const first = await savePushSubscription({ endpoint, keys: { p256dh: "a", auth: "a" } });
    const second = await savePushSubscription({ endpoint, keys: { p256dh: "b", auth: "b" } });
    expect(second.id).toBe(first.id);
    const subs = await listPushSubscriptions();
    expect(subs.filter((s) => s.endpoint === endpoint)).toHaveLength(1);
    await deletePushSubscriptionByEndpoint(endpoint);
  });

  it("deletes by endpoint", async () => {
    const sub = await savePushSubscription({
      endpoint: "https://example.com/push/storage-test-c",
      keys: { p256dh: "x", auth: "x" },
    });
    expect(await deletePushSubscriptionByEndpoint(sub.endpoint)).toBe(true);
    expect(await deletePushSubscriptionByEndpoint(sub.endpoint)).toBe(false);
  });
});
