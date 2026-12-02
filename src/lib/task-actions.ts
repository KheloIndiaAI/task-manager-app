import { createTasks, getTask, purgeTask, updateTask } from "./storage";
import { nextDueDate } from "./task-logic";
import type { NewTask, Task } from "./types";

export interface TaskChange {
  task: Task;
  /** The next occurrence, when completing a repeating task created one. */
  created: Task | null;
  /** The next occurrence, when reopening the task withdrew it. */
  removedId: string | null;
}

export async function changeTask(id: string, patch: Partial<NewTask>): Promise<TaskChange | null> {
  const before = await getTask(id);
  if (!before) return null;

  const next: Partial<NewTask> = { ...patch };
  let created: Task | null = null;
  let removedId: string | null = null;

  if (patch.dueDate !== undefined && patch.dueDate !== before.dueDate && patch.urgencyOverride === undefined) {
    next.urgencyOverride = null;
  }

  if (patch.status === "done" && before.status !== "done") {
    next.completedAt = new Date().toISOString();
    if (before.repeat && before.dueDate && !before.nextTaskId) {
      [created] = await createTasks([
        {
          ...before,
          status: "todo",
          dueDate: nextDueDate(before.dueDate, before.repeat),
          urgencyOverride: null,
          completedAt: null,
          nextTaskId: null,
          deletedAt: null,
        },
      ]);
      next.nextTaskId = created.id;
    }
  }

  if (patch.status && patch.status !== "done" && before.status === "done") {
    next.completedAt = null;
    const following = before.nextTaskId ? await getTask(before.nextTaskId) : null;
    // Only withdraw a follow-on nobody has touched.
    if (following && following.createdAt === following.updatedAt) {
      await purgeTask(following.id);
      removedId = following.id;
      next.nextTaskId = null;
    }
  }

  const task = await updateTask(id, next);
  return task && { task, created, removedId };
}
