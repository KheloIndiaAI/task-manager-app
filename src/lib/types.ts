export type Priority = "low" | "medium" | "high" | "critical";
export type Urgency = "low" | "medium" | "high" | "critical";
export type TaskStatus = "todo" | "in_progress" | "done";
export type NoteSource = "live" | "upload" | "typed";

export interface Task {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: Priority;
  urgency: Urgency;
  dueDate: string | null; // ISO date string
  noteId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Note {
  id: string;
  transcript: string;
  summary: string;
  audioUrl: string | null;
  source: NoteSource;
  taskIds: string[];
  createdAt: string;
}

export interface PushSubscriptionRecord {
  id: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  createdAt: string;
}

export const PRIORITY_ORDER: Record<Priority, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

export const URGENCY_ORDER: Record<Urgency, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};
