"use client";

import { Check, Repeat2, RotateCcw } from "lucide-react";
import { addDays } from "@/lib/dates";
import { formatTimestamp } from "@/lib/format";
import { urgencyOf } from "@/lib/task-logic";
import { LEVEL_RANK, STATUS_LABEL, STATUSES, type Task, type TaskStatus } from "@/lib/types";
import { useApp } from "./app-provider";
import { btn, compactField, DueChip, LevelChip, OwnerChip } from "./ui";

export function StatusSelect({ task, className = "" }: { task: Task; className?: string }) {
  const { patchTask } = useApp();
  return (
    <select
      aria-label={`Status of ${task.title}`}
      className={`${compactField} ${className}`}
      value={task.status}
      onChange={(event) => {
        const status = event.target.value as TaskStatus;
        void patchTask(task.id, { status }, `Moved to ${STATUS_LABEL[status]}`);
      }}
    >
      {STATUSES.map((status) => (
        <option key={status} value={status}>
          {STATUS_LABEL[status]}
        </option>
      ))}
    </select>
  );
}

export function TaskChips({ task }: { task: Task }) {
  const { today } = useApp();
  const urgency = urgencyOf(task, today);
  if (task.status === "done") {
    return (
      <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
        {task.completedAt && <>Done {formatTimestamp(task.completedAt)}</>}
        {task.owners.map((name) => (
          <OwnerChip key={name} name={name} />
        ))}
      </span>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <DueChip dueDate={task.dueDate} today={today} />
      <LevelChip level={task.priority} label="priority" />
      {LEVEL_RANK[urgency] <= 1 && <LevelChip level={urgency} label="urgency" />}
      {task.repeat && (
        <span className="inline-flex items-center gap-1 text-xs text-muted">
          <Repeat2 className="h-3.5 w-3.5" aria-hidden /> {task.repeat}
        </span>
      )}
      {task.owners.map((name) => (
        <OwnerChip key={name} name={name} />
      ))}
    </span>
  );
}

export function TaskRow({ task, decide = false }: { task: Task; decide?: boolean }) {
  const { patchTask, setOpenTaskId, today } = useApp();
  const done = task.status === "done";

  return (
    <li className="animate-rise flex flex-wrap items-start gap-x-2 gap-y-1 border-t border-line py-2.5 first:border-t-0">
      <button
        type="button"
        aria-label={done ? `Reopen ${task.title}` : `Mark ${task.title} as done`}
        onClick={() =>
          void patchTask(task.id, { status: done ? "todo" : "done" }, done ? "Reopened" : `Done: ${task.title}`)
        }
        className="group flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
      >
        <span
          className={`flex h-6 w-6 items-center justify-center rounded-full border-2 transition-colors ${
            done
              ? "border-good bg-good text-surface"
              : "border-line-strong text-transparent group-hover:border-good group-hover:text-good"
          }`}
        >
          {done ? <RotateCcw className="h-3.5 w-3.5" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
        </span>
      </button>

      <button
        type="button"
        onClick={() => setOpenTaskId(task.id)}
        className="min-w-0 flex-1 basis-40 rounded-lg px-1 py-1 text-left"
      >
        <span className={`block break-words font-medium ${done ? "text-muted line-through" : ""}`}>{task.title}</span>
        <span className="mt-1.5 block">
          <TaskChips task={task} />
        </span>
      </button>

      <div className="ml-auto flex flex-wrap items-center gap-1 pt-1">
        {decide && (
          <>
            <button
              type="button"
              className={btn.secondary}
              onClick={() => void patchTask(task.id, { dueDate: today }, "Moved to today")}
            >
              Today
            </button>
            <button
              type="button"
              className={btn.secondary}
              onClick={() => void patchTask(task.id, { dueDate: addDays(today, 1) }, "Moved to tomorrow")}
            >
              Tomorrow
            </button>
          </>
        )}
        {!decide && !done && <StatusSelect task={task} />}
      </div>
    </li>
  );
}
