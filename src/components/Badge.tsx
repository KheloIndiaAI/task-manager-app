import { Flag, Timer, CalendarClock } from "lucide-react";
import type { Priority, Urgency } from "@/lib/types";

const LEVEL_STYLES: Record<Priority | Urgency, string> = {
  critical: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300 ring-red-600/20",
  high: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300 ring-orange-600/20",
  medium: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 ring-amber-600/20",
  low: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 ring-slate-600/20",
};

export function LevelBadge({
  kind,
  level,
}: {
  kind: "Priority" | "Urgency";
  level: Priority | Urgency;
}) {
  const Icon = kind === "Urgency" ? Timer : Flag;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium ring-1 ring-inset ${LEVEL_STYLES[level]}`}
      title={`${kind}: ${level}`}
    >
      <Icon className="h-3 w-3" strokeWidth={2.5} aria-hidden />
      {level}
    </span>
  );
}

const DUE_TONE_STYLES: Record<string, string> = {
  overdue: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  today: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300",
  soon: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  later: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  none: "bg-slate-50 text-slate-400 dark:bg-slate-900 dark:text-slate-500",
};

export function DueBadge({ label, tone }: { label: string; tone: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium ${DUE_TONE_STYLES[tone]}`}
    >
      {tone !== "none" && <CalendarClock className="h-3 w-3" strokeWidth={2.5} aria-hidden />}
      {label}
    </span>
  );
}
