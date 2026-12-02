import { addDays, addMonths, daysBetween, todayISO } from "./dates";
import { LEVEL_RANK, type Level, type NewTask, type Repeat, type Task, type Urgency } from "./types";

export function urgencyFromDate(dueDate: string | null, today: string = todayISO()): Urgency {
  if (!dueDate) return "low";
  const days = daysBetween(today, dueDate);
  if (days <= 0) return "critical";
  if (days <= 2) return "high";
  if (days <= 7) return "medium";
  return "low";
}

export function higher(a: Level, b: Level): Level {
  return LEVEL_RANK[a] <= LEVEL_RANK[b] ? a : b;
}

/** Worked out when shown, so it rises as the due date approaches. */
export function urgencyOf(
  task: Pick<Task, "urgencyOverride" | "statedUrgency" | "dueDate">,
  today: string = todayISO()
): Urgency {
  return task.urgencyOverride ?? higher(task.statedUrgency, urgencyFromDate(task.dueDate, today));
}

export function compareTasks(today: string) {
  return (a: Task, b: Task) =>
    LEVEL_RANK[urgencyOf(a, today)] - LEVEL_RANK[urgencyOf(b, today)] ||
    LEVEL_RANK[a.priority] - LEVEL_RANK[b.priority] ||
    (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") ||
    a.createdAt.localeCompare(b.createdAt);
}

export function nextDueDate(dueDate: string, repeat: Repeat, today: string = todayISO()): string {
  for (let step = 1; ; step++) {
    const next =
      repeat === "monthly" ? addMonths(dueDate, step) : addDays(dueDate, step * (repeat === "weekly" ? 7 : 1));
    if (next > today) return next;
  }
}

export interface FocusGroups {
  overdue: Task[];
  inProgress: Task[];
  today: Task[];
  next: Task[];
}

/** Each open task appears in exactly one group. */
export function focusGroups(tasks: Task[], today: string): FocusGroups {
  const groups: FocusGroups = { overdue: [], inProgress: [], today: [], next: [] };
  for (const task of tasks.filter((t) => t.status !== "done").sort(compareTasks(today))) {
    if (task.dueDate && task.dueDate < today) groups.overdue.push(task);
    else if (task.status === "in_progress") groups.inProgress.push(task);
    else if (task.dueDate === today) groups.today.push(task);
    else groups.next.push(task);
  }
  return groups;
}

export type Quadrant = "now" | "schedule" | "quick" | "later";

export function quadrantOf(task: Task, today: string): Quadrant {
  const important = LEVEL_RANK[task.priority] <= 1;
  const urgent = LEVEL_RANK[urgencyOf(task, today)] <= 1;
  if (important) return urgent ? "now" : "schedule";
  return urgent ? "quick" : "later";
}

function words(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);
}

export function findDuplicate(title: string, tasks: Task[]): Task | null {
  const wanted = words(title);
  if (wanted.size === 0) return null;
  for (const task of tasks) {
    const have = words(task.title);
    const shared = [...wanted].filter((word) => have.has(word)).length;
    if (have.size > 0 && shared / new Set([...wanted, ...have]).size >= 0.6) return task;
  }
  return null;
}

export function blankTask(title: string): NewTask {
  return {
    title,
    description: "",
    status: "todo",
    priority: "medium",
    statedUrgency: "low",
    urgencyOverride: null,
    dueDate: null,
    owners: [],
    repeat: null,
    noteId: null,
    sourceQuote: null,
    reason: null,
    completedAt: null,
    nextTaskId: null,
    deletedAt: null,
  };
}
