"use client";

import { useMemo, useState } from "react";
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

export function TaskList({ tasks, onAdd, onPatch, onDelete }: Props) {
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [adding, setAdding] = useState(false);
  const [showDone, setShowDone] = useState(false);

  const sorted = useMemo(() => {
    return tasks
      .filter((t) => showDone || t.status !== "done")
      .slice()
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === "done" ? 1 : -1;
        const u = URGENCY_ORDER[a.urgency] - URGENCY_ORDER[b.urgency];
        if (u !== 0) return u;
        const p = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
        if (p !== 0) return p;
        return (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999");
      });
  }, [tasks, showDone]);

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
    <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Tasks</h2>
        <label className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />
          Show done
        </label>
      </div>

      <form onSubmit={handleAdd} className="mb-4 flex flex-wrap gap-2">
        <input
          className="min-w-[160px] flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          placeholder="Add a task… (priority/urgency auto-set from due date)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <input
          type="date"
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
        />
        <button
          type="submit"
          disabled={adding || !title.trim()}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900"
        >
          Add
        </button>
      </form>

      {sorted.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-400">No tasks yet. Add one above, or record a note.</p>
      ) : (
        <ul className="space-y-2">
          {sorted.map((task) => (
            <TaskRow key={task.id} task={task} onPatch={onPatch} onDelete={onDelete} />
          ))}
        </ul>
      )}
    </div>
  );
}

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
    <li className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
      <div className="flex items-start gap-3">
        <button
          onClick={cycleStatus}
          title="Click to change status"
          className={`mt-0.5 h-5 w-5 flex-shrink-0 rounded border text-xs ${
            task.status === "done"
              ? "border-green-600 bg-green-600 text-white"
              : task.status === "in_progress"
                ? "border-amber-500 bg-amber-400 text-white"
                : "border-slate-300 dark:border-slate-600"
          }`}
        >
          {task.status === "done" ? "✓" : task.status === "in_progress" ? "…" : ""}
        </button>

        <div className="flex-1">
          <p className={`text-sm font-medium ${task.status === "done" ? "text-slate-400 line-through" : "text-slate-900 dark:text-slate-100"}`}>
            {task.title}
          </p>
          {task.description && (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{task.description}</p>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <LevelBadge kind="Priority" level={task.priority} />
            <LevelBadge kind="Urgency" level={task.urgency} />
            <DueBadge label={due.label} tone={due.tone} />
          </div>

          {editing && (
            <div className="mt-2 space-y-2">
              <input
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={commitTitle}
                placeholder="Title"
              />
              <textarea
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                rows={2}
                value={descDraft}
                onChange={(e) => setDescDraft(e.target.value)}
                onBlur={commitDescription}
                placeholder="Description"
              />
            </div>
          )}

          {editing && (
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              <select
                className="rounded border border-slate-300 bg-white px-1.5 py-1 dark:border-slate-700 dark:bg-slate-800"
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
                className="rounded border border-slate-300 bg-white px-1.5 py-1 dark:border-slate-700 dark:bg-slate-800"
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
                className="rounded border border-slate-300 bg-white px-1.5 py-1 dark:border-slate-700 dark:bg-slate-800"
                value={task.dueDate ?? ""}
                onChange={(e) => onPatch(task.id, { dueDate: e.target.value || null })}
              />
            </div>
          )}
        </div>

        <div className="flex flex-shrink-0 gap-1 text-xs">
          {confirmingDelete ? (
            <>
              <span className="self-center text-slate-500">Delete?</span>
              <button
                onClick={() => onDelete(task.id)}
                className="rounded px-2 py-1 font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
              >
                Yes
              </button>
              <button
                onClick={() => setConfirmingDelete(false)}
                className="rounded px-2 py-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => (editing ? setEditing(false) : startEditing())}
                className="rounded px-2 py-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {editing ? "Done" : "Edit"}
              </button>
              <button
                onClick={() => setConfirmingDelete(true)}
                className="rounded px-2 py-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40"
              >
                Delete
              </button>
            </>
          )}
        </div>
      </div>
    </li>
  );
}
