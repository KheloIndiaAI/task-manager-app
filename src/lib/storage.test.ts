import { describe, expect, it } from "vitest";
import { blankEngagement } from "./engagement-logic";
import {
  createEngagements,
  createTasks,
  deletePushSubscriptionByEndpoint,
  getEngagement,
  getTask,
  listAllEngagements,
  listAllTasks,
  listContacts,
  listEngagements,
  listPushSubscriptions,
  listTasks,
  purgeEngagement,
  purgeTask,
  saveSheetChange,
  updateContact,
  savePushSubscription,
  updateEngagement,
  updateTask,
} from "./storage";
import { blankTask } from "./task-logic";
import type { Task } from "./types";

// These run against the in-memory store, because tests have no Redis settings.

describe("engagements saved twice", () => {
  it("are deleted when listed, keeping the first, so one can be restored", async () => {
    const meeting = { ...blankEngagement("Meeting with ED Finance"), date: "2027-01-05", time: "04:00 PM", venue: "Shastri Bhawan" };
    const [first, second, other] = await createEngagements([meeting, { ...meeting, time: "4 PM" }, { ...meeting, venue: "VC" }]);
    const all = await listAllEngagements();
    const state = (id: string) => Boolean(all.find((item) => item.id === id)?.deletedAt);
    expect([state(first.id), state(second.id), state(other.id)]).toEqual([false, true, false]);
    expect((await listEngagements()).filter((item) => item.subject === meeting.subject)).toHaveLength(2);
  });
});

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

describe("contact book", () => {
  it("saves people given a number on a meeting, once, and hides deleted ones", async () => {
    const [meeting] = await createEngagements([blankEngagement("Review with Kavita Rao")]);
    const kavita = { name: "Kavita Rao", role: "Director", phone: "91111 22222" };
    await saveSheetChange({ entries: [{ id: meeting.id, patch: { contacts: [kavita], attendees: [{ name: "Name only" }] } }] });
    await saveSheetChange({ entries: [{ id: meeting.id, patch: { contacts: [{ ...kavita, email: "kavita@example.org" }] } }] });
    const saved = (await listContacts()).filter((contact) => contact.phones.includes("919111122222"));
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ name: "Kavita Rao", role: "Director", emails: ["kavita@example.org"], engagementIds: [meeting.id] });
    expect((await listContacts()).some((contact) => contact.name === "Name only")).toBe(false);

    await updateContact(saved[0].id, { deletedAt: new Date().toISOString() });
    expect((await listContacts()).some((contact) => contact.id === saved[0].id)).toBe(false);
  });
});
