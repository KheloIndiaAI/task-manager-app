"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Quote, Trash2 } from "lucide-react";
import { formatTimestamp } from "@/lib/format";
import { urgencyOf } from "@/lib/task-logic";
import {
  LEVEL_LABEL,
  LEVELS,
  REPEATS,
  STATUS_LABEL,
  STATUSES,
  type Level,
  type Repeat,
  type Task,
} from "@/lib/types";
import { useApp } from "./app-provider";
import { btn, field, Sheet } from "./ui";

const REPEAT_LABEL: Record<Repeat, string> = { daily: "Every day", weekly: "Every week", monthly: "Every month" };

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {children}
    </label>
  );
}

export function TaskPanel({ task, onClose }: { task: Task; onClose: () => void }) {
  const { patchTask, deleteTask, today, owners } = useApp();
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description);
  const [ownerText, setOwnerText] = useState(task.owners.join(", "));

  const save = (patch: Parameters<typeof patchTask>[1]) => void patchTask(task.id, patch);

  const saveText = () => {
    const patch: Parameters<typeof patchTask>[1] = {};
    const names = [...new Set(ownerText.split(",").map((name) => name.trim().slice(0, 40)).filter(Boolean))].slice(0, 5);
    if (title.trim() && title.trim() !== task.title) patch.title = title.trim();
    if (description !== task.description) patch.description = description;
    if (names.join() !== task.owners.join()) patch.owners = names;
    if (Object.keys(patch).length > 0) save(patch);
  };

  return (
    <Sheet
      title="Task"
      onClose={() => {
        saveText();
        onClose();
      }}
    >
      <div className="space-y-4">
        <Row label="Title">
          <textarea
            className={`${field} text-base font-medium`}
            rows={2}
            maxLength={200}
            value={title}
            onChange={(event) => setTitle(event.target.value.replace(/\n/g, " "))}
            onBlur={saveText}
          />
        </Row>

        <fieldset>
          <legend className="mb-1 text-sm font-medium">Status</legend>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-raised p-1">
            {STATUSES.map((status) => (
              <button
                key={status}
                type="button"
                aria-pressed={task.status === status}
                onClick={() => task.status !== status && save({ status })}
                className="min-h-10 rounded-lg text-sm font-medium text-muted aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-sm"
              >
                {STATUS_LABEL[status]}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="grid grid-cols-2 gap-3">
          <Row label="Priority">
            <select
              className={field}
              value={task.priority}
              onChange={(event) => save({ priority: event.target.value as Level })}
            >
              {LEVELS.map((level) => (
                <option key={level} value={level}>
                  {LEVEL_LABEL[level]}
                </option>
              ))}
            </select>
          </Row>
          <Row label="Urgency">
            <select
              className={field}
              value={task.urgencyOverride ?? ""}
              onChange={(event) => save({ urgencyOverride: (event.target.value || null) as Level | null })}
            >
              <option value="">Automatic ({LEVEL_LABEL[urgencyOf({ ...task, urgencyOverride: null }, today)]})</option>
              {LEVELS.map((level) => (
                <option key={level} value={level}>
                  {LEVEL_LABEL[level]}
                </option>
              ))}
            </select>
          </Row>
          <Row label="Due date">
            <input
              type="date"
              className={field}
              value={task.dueDate ?? ""}
              onChange={(event) => save({ dueDate: event.target.value || null })}
            />
          </Row>
          <Row label="Repeat">
            <select
              className={field}
              value={task.repeat ?? ""}
              onChange={(event) => save({ repeat: (event.target.value || null) as Repeat | null })}
            >
              <option value="">Doesn&apos;t repeat</option>
              {REPEATS.map((repeat) => (
                <option key={repeat} value={repeat}>
                  {REPEAT_LABEL[repeat]}
                </option>
              ))}
            </select>
          </Row>
        </div>
        {task.repeat && !task.dueDate && <p className="text-sm text-warn">Add a due date so this task can repeat.</p>}

        <Row label="Owners, separated by commas">
          <input
            className={field}
            list="owner-names"
            value={ownerText}
            onChange={(event) => setOwnerText(event.target.value)}
            onBlur={saveText}
          />
        </Row>
        <datalist id="owner-names">
          {owners.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>

        <Row label="Details">
          <textarea
            className={field}
            rows={4}
            maxLength={2000}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            onBlur={saveText}
          />
        </Row>

        {task.noteId && (
          <div className="rounded-xl bg-raised p-3 text-sm">
            {task.sourceQuote && (
              <p className="flex gap-2">
                <Quote className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
                {task.sourceQuote}
              </p>
            )}
            {task.reason && <p className="mt-1 text-muted">Why this priority: {task.reason}</p>}
            <Link
              href={`/notes#note-${task.noteId}`}
              onClick={onClose}
              className="mt-2 inline-block font-medium text-accent-ink underline underline-offset-4"
            >
              Open the note
            </Link>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
          <p className="text-xs text-muted">
            {task.completedAt ? `Done ${formatTimestamp(task.completedAt)}` : `Added ${formatTimestamp(task.createdAt)}`}
          </p>
          <button
            type="button"
            className={btn.danger}
            onClick={() => {
              onClose();
              void deleteTask(task);
            }}
          >
            <Trash2 className="h-4 w-4" aria-hidden /> Delete
          </button>
        </div>
      </div>
    </Sheet>
  );
}
