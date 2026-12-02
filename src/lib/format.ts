export type DueTone = "overdue" | "today" | "soon" | "later" | "none";

export function formatDueDate(dueDate: string | null): { label: string; tone: DueTone } {
  if (!dueDate) return { label: "No due date", tone: "none" };

  const due = new Date(dueDate + "T00:00:00");
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((due.getTime() - today.getTime()) / 86_400_000);

  const dateLabel = due.toLocaleDateString(undefined, { month: "short", day: "numeric" });

  if (days < 0) return { label: `Overdue – was due ${dateLabel}`, tone: "overdue" };
  if (days === 0) return { label: "Due today", tone: "today" };
  if (days === 1) return { label: "Due tomorrow", tone: "soon" };
  if (days <= 6) return { label: `Due ${dateLabel} (in ${days}d)`, tone: "soon" };
  return { label: `Due ${dateLabel}`, tone: "later" };
}

export function formatTimestamp(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
