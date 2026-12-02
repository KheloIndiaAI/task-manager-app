"use client";

import { useState } from "react";
import { Quote } from "lucide-react";
import { findDuplicate, higher, urgencyFromDate } from "@/lib/task-logic";
import { LEVEL_LABEL, LEVEL_RANK, LEVELS, type Level, type Note } from "@/lib/types";
import { useApp } from "./app-provider";
import { btn, compactField, field } from "./ui";

/** Nothing from a note becomes a task until it is accepted here. */
export function ReviewList({ note, onFinished }: { note: Note; onFinished?: () => void }) {
  const { tasks, reviewNote, today } = useApp();
  const open = tasks.filter((task) => task.status !== "done");
  const [drafts, setDrafts] = useState(() =>
    note.suggestions.map((suggestion) => {
      const duplicate = findDuplicate(suggestion.title, open);
      return { ...suggestion, duplicate: duplicate?.title ?? null, ticked: !duplicate, ownerText: suggestion.owners.join(", ") };
    })
  );
  const [busy, setBusy] = useState(false);
  const chosen = drafts.filter((draft) => draft.ticked);
  const missingTitle = chosen.some((draft) => !draft.title.trim());

  const edit = (id: string, change: Partial<(typeof drafts)[number]>) =>
    setDrafts((list) => list.map((draft) => (draft.id === id ? { ...draft, ...change } : draft)));

  async function finish(accepted: typeof drafts) {
    if (busy) return;
    setBusy(true);
    const ok = await reviewNote(
      note.id,
      accepted.map(({ id, title, dueDate, priority, urgency, ownerText }) => ({
        id,
        title: title.trim(),
        dueDate,
        priority,
        urgency,
        owners: ownerText.split(",").map((name) => name.trim().slice(0, 40)).filter(Boolean).slice(0, 5),
      }))
    );
    setBusy(false);
    if (ok) onFinished?.();
  }

  return (
    <div>
      <ul className="space-y-3">
        {drafts.map((draft) => (
          <li
            key={draft.id}
            className={`rounded-xl border p-3 ${draft.ticked ? "border-accent" : "border-line bg-raised"}`}
          >
            <div className="flex items-center gap-1">
              <label className="flex h-11 w-9 shrink-0 items-center">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-accent"
                  checked={draft.ticked}
                  onChange={(event) => edit(draft.id, { ticked: event.target.checked })}
                />
                <span className="sr-only">Add {draft.title}</span>
              </label>
              <input
                aria-label="Title"
                className={`${field} font-medium`}
                maxLength={200}
                value={draft.title}
                onChange={(event) => edit(draft.id, { title: event.target.value })}
              />
            </div>

            <div className="mt-2 flex flex-wrap gap-2">
              <input
                type="date"
                aria-label="Due date"
                className={compactField}
                value={draft.dueDate ?? ""}
                onChange={(event) => edit(draft.id, { dueDate: event.target.value || null })}
              />
              {(["priority", "urgency"] as const).map((key) => (
                <select
                  key={key}
                  aria-label={key === "priority" ? "Priority" : "Urgency"}
                  className={compactField}
                  value={key === "priority" ? draft.priority : higher(draft.urgency, urgencyFromDate(draft.dueDate, today))}
                  onChange={(event) => edit(draft.id, { [key]: event.target.value as Level })}
                >
                  {LEVELS.map((level) => (
                    <option
                      key={level}
                      value={level}
                      // The due date already makes it at least this urgent.
                      disabled={key === "urgency" && LEVEL_RANK[level] > LEVEL_RANK[urgencyFromDate(draft.dueDate, today)]}
                    >
                      {LEVEL_LABEL[level]} {key}
                    </option>
                  ))}
                </select>
              ))}
              <input
                aria-label="Owners, separated by commas"
                placeholder="Owner"
                className={`${compactField} w-32 flex-1`}
                value={draft.ownerText}
                onChange={(event) => edit(draft.id, { ownerText: event.target.value })}
              />
            </div>

            {draft.duplicate && <p className="mt-2 text-sm text-warn">Looks like “{draft.duplicate}”, already on your list.</p>}
            {draft.sourceQuote && (
              <p className="mt-2 flex gap-2 text-sm text-muted">
                <Quote className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                {draft.sourceQuote}
              </p>
            )}
            {draft.reason && <p className="mt-1 text-sm text-muted">Why this priority: {draft.reason}</p>}
          </li>
        ))}
      </ul>

      {missingTitle && <p className="mt-3 text-sm text-danger">Give every ticked task a title.</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className={`${btn.primary} min-h-11`}
          disabled={busy || chosen.length === 0 || missingTitle}
          onClick={() => void finish(chosen)}
        >
          Add {chosen.length} {chosen.length === 1 ? "task" : "tasks"}
        </button>
        <button type="button" className={`${btn.ghost} min-h-11`} disabled={busy} onClick={() => void finish([])}>
          Keep as a note only
        </button>
      </div>
    </div>
  );
}
