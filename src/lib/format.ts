import { APP_TIMEZONE, daysBetween, formatDay, todayISO } from "./dates";

export type DueTone = "overdue" | "today" | "soon" | "later" | "none";

export function formatDueDate(
  dueDate: string | null,
  today: string = todayISO()
): { label: string; tone: DueTone } {
  if (!dueDate) return { label: "No date", tone: "none" };
  const days = daysBetween(today, dueDate);

  if (days === -1) return { label: "Yesterday", tone: "overdue" };
  if (days < 0) return { label: `${-days} days late`, tone: "overdue" };
  if (days === 0) return { label: "Today", tone: "today" };
  if (days === 1) return { label: "Tomorrow", tone: "soon" };
  if (days <= 6) return { label: formatDay(dueDate, { weekday: "long" }), tone: "soon" };
  return { label: formatDay(dueDate), tone: "later" };
}

export function formatTimestamp(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: APP_TIMEZONE,
  }).format(new Date(iso));
}

export function formatSeconds(total: number): string {
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
