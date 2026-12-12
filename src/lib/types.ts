import type { RichText } from "./rich-text";

export type Level = "low" | "medium" | "high" | "critical";
export type Priority = Level;
export type Urgency = Level;
export type TaskStatus = "todo" | "in_progress" | "done";
export type Repeat = "daily" | "weekly" | "monthly";
export type EngagementTone = "normal" | "flag" | "travel" | "social";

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

export const ENGAGEMENT_TONES: EngagementTone[] = ["normal", "flag", "travel", "social"];

export const ENGAGEMENT_TONE_LABEL: Record<EngagementTone, string> = {
  normal: "Standard",
  flag: "Important",
  travel: "Travel",
  social: "Personal or social",
};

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

/** Someone to do with a meeting: who it is with, or who attends. */
export interface Person {
  name: string;
  /** Designation or organisation. */
  role?: string;
  phone?: string;
  email?: string;
}

/** A calendar entry: a meeting, call, event or trip with a time and a place, not an action item. */
export interface Engagement {
  id: string;
  date: string | null; // YYYY-MM-DD, null while not yet scheduled
  /** The last day of something that runs over several, such as "26 to 30 Dec"; null for a single day. */
  endDate: string | null;
  time: string | null; // free text, e.g. "05:00 PM" or "10:00 AM - 12:00 PM"
  subject: string;
  venue: string;
  tone: EngagementTone;
  noteId: string | null;
  sourceQuote: string | null;
  /** Typed after the word "Footer": shown, worded as given, in the grey box under the table. */
  footer: boolean;
  /** The people to be met, with how to reach them. Kept in the app only: never printed or downloaded. */
  contacts: Person[];
  attendees: Person[];
  /** Where an online meeting is held. Kept in the app only: never printed or downloaded. */
  link: string;
  /** When it was ticked off as complete, which takes it off the sheet. */
  doneAt: string | null;
  /** When it was called off. It stays on the sheet, struck through, until its time is over. */
  cancelledAt?: string | null;
  /** How the fields above are laid out on the sheet. Ignored for a field whose words have since changed. */
  format?: EngagementFormat;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EngagementFormat {
  time?: RichText | null;
  subject?: RichText | null;
  venue?: RichText | null;
}

export type NewEngagement = Omit<Engagement, "id" | "createdAt" | "updatedAt">;

/** Edits to the parts of the sheet that belong to no entry: its title, headings and dates. */
export interface SheetFormat {
  /** Keyed by "title", "heading:0" to "heading:2", "unscheduled", "day:YYYY-MM-DD" or "day:YYYY-MM-DD..YYYY-MM-DD". */
  cells: Record<string, RichText>;
  /** Row colours by date, or by "YYYY-MM-DD..YYYY-MM-DD" for a stretch of days. */
  fills: Record<string, string>;
}

export interface SheetPatch {
  cells?: Record<string, RichText | null>;
  fills?: Record<string, string | null>;
}

/** One edit to the sheet, however many cells it touches. */
export interface SheetChange {
  entries: { id: string; patch: Partial<NewEngagement> }[];
  sheet?: SheetPatch;
}

/** The sheet as it last stood on one day. */
export interface SheetSnapshot {
  /** That day, YYYY-MM-DD. */
  id: string;
  savedAt: string;
  entries: Engagement[];
  format: SheetFormat;
}

export interface PushSubscriptionRecord {
  id: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  createdAt: string;
}
