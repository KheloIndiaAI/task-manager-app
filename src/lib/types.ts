export type Level = "low" | "medium" | "high" | "critical";
export type Priority = Level;
export type Urgency = Level;
export type TaskStatus = "todo" | "in_progress" | "done";
export type Repeat = "daily" | "weekly" | "monthly";
export type NoteSource = "live" | "upload" | "typed";
export type NoteStatus = "plain" | "review" | "sorted" | "failed";

export const LEVELS: Level[] = ["critical", "high", "medium", "low"];
export const STATUSES: TaskStatus[] = ["todo", "in_progress", "done"];
export const REPEATS: Repeat[] = ["daily", "weekly", "monthly"];

export const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: "To do",
  in_progress: "In progress",
  done: "Done",
};

export const LEVEL_LABEL: Record<Level, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
};

export const LEVEL_RANK: Record<Level, number> = { critical: 0, high: 1, medium: 2, low: 3 };

export interface Task {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: Priority;
  /** What the note or the person said about time pressure. The due date can only raise it. */
  statedUrgency: Urgency;
  /** A manual choice that wins until the due date changes. */
  urgencyOverride: Urgency | null;
  dueDate: string | null; // YYYY-MM-DD
  owners: string[];
  repeat: Repeat | null;
  noteId: string | null;
  sourceQuote: string | null;
  reason: string | null;
  completedAt: string | null;
  /** The follow-on created when a repeating task was completed, so it is only created once. */
  nextTaskId: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type NewTask = Omit<Task, "id" | "createdAt" | "updatedAt">;

export interface Suggestion {
  id: string;
  title: string;
  description: string;
  dueDate: string | null;
  priority: Priority;
  urgency: Urgency;
  owners: string[];
  sourceQuote: string | null;
  reason: string | null;
}

export interface Note {
  id: string;
  transcript: string;
  summary: string;
  source: NoteSource;
  status: NoteStatus;
  error: string | null;
  suggestions: Suggestion[];
  taskIds: string[];
  createdAt: string;
}

export interface PushSubscriptionRecord {
  id: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  createdAt: string;
}
