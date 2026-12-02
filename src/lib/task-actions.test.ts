import { describe, expect, it } from "vitest";
import { createTasks, getTask } from "./storage";
import { changeTask } from "./task-actions";
import { blankTask } from "./task-logic";
import type { NewTask } from "./types";

const create = async (patch: Partial<NewTask>) => (await createTasks([{ ...blankTask("Report"), ...patch }]))[0];

describe("changeTask", () => {
  it("creates one follow-on for a repeating task, and withdraws it on reopen", async () => {
    const task = await create({ repeat: "weekly", dueDate: "2026-01-05" });
    const done = await changeTask(task.id, { status: "done" });
    expect(done?.task.completedAt).toBeTruthy();
    expect(done?.created).toMatchObject({ title: "Report", status: "todo", completedAt: null });
    expect(done?.created?.id).not.toBe(task.id);

    const again = await changeTask(task.id, { status: "done" });
    expect(again?.created).toBeNull();

    const reopened = await changeTask(task.id, { status: "todo" });
    expect(reopened?.removedId).toBe(done?.created?.id);
    expect(reopened?.task).toMatchObject({ completedAt: null, nextTaskId: null });
    expect(await getTask(done!.created!.id)).toBeNull();
  });

  it("clears a manual urgency when the date changes", async () => {
    const task = await create({ urgencyOverride: "low" });
    expect((await changeTask(task.id, { dueDate: "2026-06-20" }))?.task.urgencyOverride).toBeNull();
  });

  it("returns null for an unknown task", async () => {
    expect(await changeTask("missing", { status: "done" })).toBeNull();
  });
});
