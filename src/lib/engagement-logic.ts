import type { Engagement, NewEngagement } from "./types";

export function blankEngagement(subject: string): NewEngagement {
  return {
    date: null,
    time: null,
    subject,
    venue: "",
    tone: "normal",
    noteId: null,
    sourceQuote: null,
    deletedAt: null,
  };
}

/** The minute of day a free-text time starts at, or null when it can't be read. */
export function parseTimeStart(raw: string | null): number | null {
  if (!raw) return null;
  const match = raw.match(/(\d{1,2}):(\d{2})\s*([AaPp]\.?\s?[Mm]\.?)?/);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  const meridiem = match[3]?.toLowerCase().replace(/[.\s]/g, "");
  if (meridiem === "pm" && hour < 12) hour += 12;
  if (meridiem === "am" && hour === 12) hour = 0;
  return hour * 60 + minute;
}

/**
 * True once the entry's date (and, when readable, its start time) is behind the given moment.
 * An unscheduled entry (no date) is never past, and an unreadable time keeps it for the whole day.
 */
export function isPast(entry: Pick<Engagement, "date" | "time">, today: string, minutesNow: number): boolean {
  if (!entry.date) return false;
  if (entry.date < today) return true;
  if (entry.date > today) return false;
  const start = parseTimeStart(entry.time);
  return start !== null && start < minutesNow;
}

export function compareEngagements(a: Engagement, b: Engagement): number {
  const date = (a.date ?? "9999-99-99").localeCompare(b.date ?? "9999-99-99");
  if (date !== 0) return date;
  const timeA = parseTimeStart(a.time);
  const timeB = parseTimeStart(b.time);
  if (timeA !== null && timeB !== null && timeA !== timeB) return timeA - timeB;
  return a.createdAt.localeCompare(b.createdAt);
}
