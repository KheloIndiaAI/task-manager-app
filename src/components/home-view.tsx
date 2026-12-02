"use client";

import Link from "next/link";
import { AlarmClock, ArrowRight, CalendarCheck, CircleDot, Inbox, Mic } from "lucide-react";
import { addDays, formatDay, todayISO } from "@/lib/dates";
import { focusGroups } from "@/lib/task-logic";
import { LEVEL_LABEL, LEVELS, type Level, type Task } from "@/lib/types";
import { useApp } from "./app-provider";
import { QuickAdd } from "./quick-add";
import { TaskRow } from "./task-row";
import { btn, card, Empty } from "./ui";

const STAT_TONE = {
  danger: "text-danger",
  warn: "text-warn",
  info: "text-info",
  accent: "text-accent-ink",
};

function Stat({
  href,
  label,
  value,
  icon: Icon,
  tone,
}: {
  href: string;
  label: string;
  value: number;
  icon: typeof Inbox;
  tone: keyof typeof STAT_TONE;
}) {
  return (
    <Link
      href={href}
      className="group rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-accent"
    >
      <span className="flex items-center justify-between gap-2 text-sm text-muted">
        {label}
        <Icon className={`h-4.5 w-4.5 ${value > 0 ? STAT_TONE[tone] : ""}`} aria-hidden />
      </span>
      <span className={`mt-1 block text-3xl font-semibold tabular-nums ${value > 0 ? STAT_TONE[tone] : "text-muted"}`}>
        {value}
      </span>
    </Link>
  );
}

function Section({ title, tasks, decide }: { title: string; tasks: Task[]; decide?: boolean }) {
  if (tasks.length === 0) return null;
  return (
    <section className="mt-5 first:mt-0">
      <h3 className="flex items-baseline gap-2 text-sm font-semibold">
        {title} <span className="font-normal text-muted">{tasks.length}</span>
      </h3>
      <ul className="mt-1">
        {tasks.map((task) => (
          <TaskRow key={task.id} task={task} decide={decide} />
        ))}
      </ul>
    </section>
  );
}

const LEVEL_BAR: Record<Level, string> = {
  critical: "bg-danger",
  high: "bg-warn",
  medium: "bg-info",
  low: "bg-line-strong",
};

export function HomeView() {
  const { tasks, notes, today, setCaptureOpen } = useApp();
  const groups = focusGroups(tasks, today);
  const open = tasks.filter((task) => task.status !== "done");
  const toReview = notes.reduce((sum, note) => sum + note.suggestions.length, 0);
  const done = tasks
    .filter((task) => task.completedAt)
    .sort((a, b) => b.completedAt!.localeCompare(a.completedAt!));
  const weekStart = addDays(today, -6);
  const doneThisWeek = done.filter((task) => todayISO(new Date(task.completedAt!)) >= weekStart).length;

  const week = Array.from({ length: 7 }, (_, index) => {
    const day = addDays(today, index);
    return { day, count: open.filter((task) => task.dueDate === day).length };
  });
  const busiest = Math.max(1, ...week.map(({ count }) => count));
  const byPriority = LEVELS.map((level) => ({ level, count: open.filter((task) => task.priority === level).length }));
  const isNew = tasks.length === 0 && notes.length === 0;

  return (
    <>
      <header className="mb-5">
        <p className="text-sm text-muted">{formatDay(today, { weekday: "long", day: "numeric", month: "long" })}</p>
        <h1 className="mt-0.5 text-2xl font-semibold tracking-tight">Today</h1>
      </header>

      <QuickAdd />

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat href="/tasks?show=overdue" label="Overdue" value={groups.overdue.length} icon={AlarmClock} tone="danger" />
        <Stat
          href="/tasks?show=today"
          label="Due today"
          value={open.filter((task) => task.dueDate === today).length}
          icon={CalendarCheck}
          tone="warn"
        />
        <Stat
          href="/tasks?show=in_progress"
          label="In progress"
          value={open.filter((task) => task.status === "in_progress").length}
          icon={CircleDot}
          tone="info"
        />
        <Stat href="/notes" label="To review" value={toReview} icon={Inbox} tone="accent" />
      </div>

      {toReview > 0 && (
        <Link
          href="/notes"
          className="mt-4 flex min-h-14 items-center gap-3 rounded-2xl bg-accent-soft px-4 py-3 font-medium text-accent-ink"
        >
          <Inbox className="h-5 w-5 shrink-0" aria-hidden />
          <span className="flex-1">
            {toReview} {toReview === 1 ? "suggestion" : "suggestions"} from your notes to review
          </span>
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      )}

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section className={card} aria-label="What to work on">
          {isNew ? (
            <Empty title="Start with what's on your mind">
              <p>Record or type a note, then choose which tasks to keep. Or type a single task above.</p>
              <button type="button" className={`${btn.primary} mt-4`} onClick={() => setCaptureOpen(true)}>
                <Mic className="h-4 w-4" aria-hidden /> New note
              </button>
            </Empty>
          ) : tasks.length === 0 ? (
            <Empty title="No tasks yet">
              <p>Type one above, or accept suggestions from your notes.</p>
            </Empty>
          ) : open.length === 0 ? (
            <Empty title="Everything is done">
              <p>Add a task above when something new comes up.</p>
            </Empty>
          ) : (
            <>
              <Section title="Overdue: decide what happens" tasks={groups.overdue} decide />
              <Section title="In progress" tasks={groups.inProgress} />
              <Section title="Due today" tasks={groups.today} />
              <Section title="Next" tasks={groups.next.slice(0, 6)} />
              {groups.next.length > 6 && (
                <Link
                  href="/tasks"
                  className="mt-3 inline-block text-sm font-medium text-accent-ink underline underline-offset-4"
                >
                  See all {open.length} open tasks
                </Link>
              )}
            </>
          )}
        </section>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
          <section className={card}>
            <h2 className="text-sm font-semibold">Next 7 days</h2>
            <ol className="mt-3 grid h-32 grid-cols-7 items-end gap-1.5">
              {week.map(({ day, count }) => (
                <li key={day} className="flex h-full flex-col items-center justify-end gap-1 text-xs">
                  <span className={count ? "font-semibold" : "text-muted"}>{count}</span>
                  <span
                    aria-hidden
                    className={`w-full rounded-t ${day === today ? "bg-accent" : "bg-line-strong"}`}
                    style={{ height: `${(count / busiest) * 72}px`, minHeight: 2 }}
                  />
                  <span className={day === today ? "font-semibold" : "text-muted"}>
                    {formatDay(day, { weekday: "short" })}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <section className={card}>
            <h2 className="text-sm font-semibold">Open by priority</h2>
            <ul className="mt-3 space-y-2.5">
              {byPriority.map(({ level, count }) => (
                <li key={level}>
                  <Link
                    href={`/tasks?priority=${level}`}
                    className="grid grid-cols-[64px_minmax(0,1fr)_24px] items-center gap-2 rounded text-sm hover:text-accent-ink"
                  >
                    <span>{LEVEL_LABEL[level]}</span>
                    <span aria-hidden className="h-2 rounded-full bg-raised">
                      <span
                        className={`block h-full rounded-full ${LEVEL_BAR[level]}`}
                        style={{ width: `${open.length ? (count / open.length) * 100 : 0}%` }}
                      />
                    </span>
                    <span className="text-right font-semibold tabular-nums">{count}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section className={`${card} sm:col-span-2 lg:col-span-1`}>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold">Recently done</h2>
              <span className="text-xs text-muted">{doneThisWeek} in the last 7 days</span>
            </div>
            {done.length === 0 ? (
              <p className="mt-2 text-sm text-muted">Finished tasks appear here, and you can reopen them.</p>
            ) : (
              <>
                <ul className="mt-1">
                  {done.slice(0, 4).map((task) => (
                    <TaskRow key={task.id} task={task} />
                  ))}
                </ul>
                <Link
                  href="/tasks?show=done"
                  className="mt-1 inline-block text-sm font-medium text-accent-ink underline underline-offset-4"
                >
                  See history
                </Link>
              </>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
