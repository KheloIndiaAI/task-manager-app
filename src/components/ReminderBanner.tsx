import { AlarmClock } from "lucide-react";
import type { Task } from "@/lib/types";
import { formatDueDate } from "@/lib/format";

export function ReminderBanner({ tasks }: { tasks: Task[] }) {
  const open = tasks.filter((t) => t.status !== "done" && t.dueDate);
  const overdue = open.filter((t) => formatDueDate(t.dueDate).tone === "overdue");
  const dueToday = open.filter((t) => formatDueDate(t.dueDate).tone === "today");

  if (overdue.length === 0 && dueToday.length === 0) return null;

  return (
    <div className="animate-fade-in-up rounded-2xl border border-red-200 bg-red-50 p-4 shadow-sm dark:border-red-900 dark:bg-red-950/40">
      <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-red-800 dark:text-red-300">
        <AlarmClock className="h-4 w-4 flex-shrink-0" />
        {overdue.length > 0 && `${overdue.length} overdue`}
        {overdue.length > 0 && dueToday.length > 0 && ", "}
        {dueToday.length > 0 && `${dueToday.length} due today`}
      </p>
      <ul className="space-y-1 text-sm text-red-700 dark:text-red-300">
        {[...overdue, ...dueToday].map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-x-2">
            <span className="font-medium">{t.title}</span>
            <span className="text-xs opacity-80">{formatDueDate(t.dueDate).label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
