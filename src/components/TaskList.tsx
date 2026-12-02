"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  Calendar,
  CalendarDays,
  CheckCircle2,
  Circle,
  CircleDot,
  Inbox,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import type { Priority, Task, TaskStatus, Urgency } from "@/lib/types";
import { PRIORITY_ORDER, URGENCY_ORDER } from "@/lib/types";
import { DueBadge, LevelBadge } from "./Badge";
import { formatDueDate } from "@/lib/format";

const LEVELS: (Priority | Urgency)[] = ["critical", "high", "medium", "low"];
const STATUSES: TaskStatus[] = ["todo", "in_progress", "done"];

interface Props {
  tasks: Task[];
  onAdd: (input: { title: string; dueDate: string | null }) => Promise<void>;
  onPatch: (id: string, patch: Partial<Task>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

type GroupKey = "overdue" | "today" | "upcoming" | "noDate" | "done";

const GROUP_META: Record<GroupKey, { label: string; icon: typeof Inbox; accent: string }> = {
  overdue: { label: "Overdue", icon: AlertCircle, accent: "text-red-600 dark:text-red-400" },
  today: { label: "Due today", icon: CalendarDays, accent: "text-orange-600 dark:text-orange-400" },
  upcoming: { label: "Upcoming", icon: Calendar, accent: "text-slate-500 dark:text-slate-400" },
  noDate: { label: "No due date", icon: Inbox, accent: "text-slate-500 dark:text-slate-400" },
  done: { label: "Done", icon: CheckCircle2, accent: "text-green-600 dark:text-green-400" },
};

function groupOf(task: Task): GroupKey {
  if (task.status === "done") return "done";
  const tone = formatDueDate(task.dueDate).tone;
  if (tone === "overdue") return "overdue";
  if (tone === "today") return "today";
  if (tone === "none") return "noDate";
  return "upcoming";
}

export function TaskList({ tasks, onAdd, onPatch, onDelete }: Props) {
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [adding, setAdding] = useState(false);
  const [showDone, setShowDone] = useState(false);

  const groups = useMemo(() => {
    const visible = tasks.filter((t) => showDone || t.status !== "done");
    const byGroup = new Map<GroupKey, Task[]>();
    for (const task of visible) {
      const key = groupOf(task);
      if (!byGroup.has(key)) byGroup.set(key, []);
      byGroup.get(key)!.push(task);
    }
    const sortFn = (a: Task, b: Task) => {
      const u = URGENCY_ORDER[a.urgency] - URGENCY_ORDER[b.urgency];
      if (u !== 0) return u;
      const p = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
      if (p !== 0) return p;
      return (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999");
    };
    const order: GroupKey[] = ["overdue", "today", "upcoming", "noDate", "done"];
    return order
      .map((key) => ({ key, tasks: (byGroup.get(key) ?? []).sort(sortFn) }))
      .filter((g) => g.tasks.length > 0);
  }, [tasks, showDone]);

  const totalOpen = tasks.filter((t) => t.status !== "done").length;

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setAdding(true);
    try {
      await onAdd({ title: title.trim(), dueDate: dueDate || null });
      setTitle("");
      setDueDate("");
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="flex items-baseline gap-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
          Tasks
          {totalOpen > 0 && (
            <span className="text-sm font-normal text-slate-400 dark:text-slate-500">{totalOpen} open</span>
          )}
        </h2>
        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <input
            type="checkbox"
            checked={showDone}
            onChange={(e) => setShowDone(e.target.checked)}
            className="h-4 w-4 rounded accent-slate-900 dark:accent-slate-100"
          />
          Show done
        </label>
      </div>

      <form onSubmit={handleAdd} className="mb-5 flex flex-col gap-2 sm:flex-row">
        <input
          className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-slate-100/10"
          placeholder="Add a task…"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <div className="flex gap-2">
          <input
            type="date"
            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:flex-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
          <button
            type="submit"
            disabled={adding || !title.trim()}
            aria-label="Add task"
            className="flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-opacity disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900"
          >
            <Plus className="h-4 w-4" />
            <span className="sm:hidden">Add</span>
          </button>
        </div>
      </form>

      {groups.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-10 text-center">
          <Inbox className="h-8 w-8 text-slate-300 dark:text-slate-700" />
          <p className="text-sm text-slate-400">No tasks yet. Add one above, or record a note.</p>
        </div>
      ) : (
        <div className="space-y-5">
          {groups.map(({ key, tasks: groupTasks }) => {
            const meta = GROUP_META[key];
            const Icon = meta.icon;
            return (
              <div key={key}>
                <div className={`mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide ${meta.accent}`}>
                  <Icon className="h-3.5 w-3.5" />
                  {meta.label}
                  <span className="font-normal normal-case text-slate-400 dark:text-slate-500">
                    {groupTasks.length}
                  </span>
                </div>
                <ul className="space-y-2">
                  {groupTasks.map((task) => (
                    <TaskRow key={task.id} task={task} onPatch={onPatch} onDelete={onDelete} />
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const STATUS_ICON: Record<TaskStatus, typeof Circle> = {
  todo: Circle,
  in_progress: CircleDot,
  done: CheckCircle2,
};

function TaskRow({
  task,
  onPatch,
  onDelete,
}: {
  task: Task;
  onPatch: (id: string, patch: Partial<Task>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [titleDraft, setTitleDraft] = useState(task.title);
  const [descDraft, setDescDraft] = useState(task.description);
  const due = formatDueDate(task.dueDate);
  const StatusIcon = STATUS_ICON[task.status];

  function startEditing() {
    setTitleDraft(task.title);
    setDescDraft(task.description);
    setEditing(true);
  }

  function commitTitle() {
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== task.title) onPatch(task.id, { title: trimmed });
    else setTitleDraft(task.title);
  }

  function commitDescription() {
    if (descDraft !== task.description) onPatch(task.id, { description: descDraft });
  }

  function cycleStatus() {
    const idx = STATUSES.indexOf(task.status);
    const next = STATUSES[(idx + 1) % STATUSES.length];
    onPatch(task.id, { status: next });
  }

  return (
    <li className="animate-fade-in-up rounded-xl border border-slate-200 bg-white p-3 transition-colors dark:border-slate-800 dark:bg-slate-900/60">
      <div className="flex items-start gap-2.5">
        <button
          onClick={cycleStatus}
          title="Click to change status"
          aria-label={`Status: ${task.status.replace("_", " ")}`}
          className={`-m-2 flex-shrink-0 rounded-full p-2 ${
            task.status === "done"
              ? "text-green-600 dark:text-green-500"
              : task.status === "in_progress"
                ? "text-amber-500"
                : "text-slate-300 hover:text-slate-400 dark:text-slate-600 dark:hover:text-slate-500"
          }`}
        >
          <StatusIcon className="h-5 w-5" strokeWidth={2} fill={task.status === "done" ? "currentColor" : "none"} />
        </button>

        <div className="min-w-0 flex-1">
          <p
            className={`text-sm font-medium break-words ${
              task.status === "done" ? "text-slate-400 line-through" : "text-slate-900 dark:text-slate-100"
            }`}
          >
            {task.title}
          </p>
          {task.description && (
            <p className="mt-0.5 text-xs text-slate-500 break-words dark:text-slate-400">{task.description}</p>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <LevelBadge kind="Priority" level={task.priority} />
            <LevelBadge kind="Urgency" level={task.urgency} />
            <DueBadge label={due.label} tone={due.tone} />
          </div>

          {editing && (
            <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <input
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={commitTitle}
                placeholder="Title"
              />
              <textarea
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                rows={2}
                value={descDraft}
                onChange={(e) => setDescDraft(e.target.value)}
                onBlur={commitDescription}
                placeholder="Description"
              />
              <div className="flex flex-wrap gap-2 text-xs">
                <select
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-800"
                  value={task.priority}
                  onChange={(e) => onPatch(task.id, { priority: e.target.value as Priority })}
                >
                  {LEVELS.map((l) => (
                    <option key={l} value={l}>
                      Priority: {l}
                    </option>
                  ))}
                </select>
                <select
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-800"
                  value={task.urgency}
                  onChange={(e) => onPatch(task.id, { urgency: e.target.value as Urgency })}
                >
                  {LEVELS.map((l) => (
                    <option key={l} value={l}>
                      Urgency: {l}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-800"
                  value={task.dueDate ?? ""}
                  onChange={(e) => onPatch(task.id, { dueDate: e.target.value || null })}
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-shrink-0 items-start gap-0.5">
          {confirmingDelete ? (
            <>
              <button
                onClick={() => onDelete(task.id)}
                className="rounded-lg px-2 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
              >
                Confirm
              </button>
              <button
                onClick={() => setConfirmingDelete(false)}
                className="rounded-lg px-2 py-1.5 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => (editing ? setEditing(false) : startEditing())}
                aria-label={editing ? "Done editing" : "Edit task"}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-300"
              >
                <Pencil className="h-4 w-4" />
              </button>
              <button
                onClick={() => setConfirmingDelete(true)}
                aria-label="Delete task"
                className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950/40"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      </div>
    </li>
  );
}
