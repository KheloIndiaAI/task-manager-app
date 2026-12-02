"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { parseQuickAdd } from "@/lib/quick-add";
import { useApp } from "./app-provider";
import { btn, DueChip, LevelChip, OwnerChip } from "./ui";

export function QuickAdd() {
  const { addTask, today } = useApp();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const parsed = parseQuickAdd(text, today);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!parsed.title) {
      setError("Type what needs doing.");
      return;
    }
    setSaving(true);
    if (await addTask({ ...parsed, title: parsed.title.slice(0, 200), owners: parsed.owners.slice(0, 5) })) setText("");
    setSaving(false);
  }

  return (
    <form onSubmit={submit} className="rounded-2xl border border-line bg-surface p-2 focus-within:border-accent focus-within:ring-1 focus-within:ring-accent">
      <div className="flex items-center gap-2">
        <input
          id="quick-add"
          aria-label="Add a task"
          aria-describedby="quick-add-help"
          autoComplete="off"
          enterKeyHint="done"
          placeholder="Send the budget tomorrow !high @Asha"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setError("");
          }}
          className="min-h-11 min-w-0 flex-1 rounded-lg bg-transparent px-3 text-base outline-none!"
        />
        <button type="submit" className={`${btn.primary} min-h-11`}>
          <Plus className="h-4 w-4" aria-hidden /> Add
        </button>
      </div>
      <div id="quick-add-help" className="flex min-h-7 flex-wrap items-center gap-1.5 px-3 pb-1 text-xs text-muted">
        {error ? (
          <span role="alert" className="text-danger">
            {error}
          </span>
        ) : text.trim() ? (
          <>
            <DueChip dueDate={parsed.dueDate} today={today} />
            <LevelChip level={parsed.priority} label="priority" />
            {parsed.statedUrgency !== "low" && <LevelChip level={parsed.statedUrgency} label="urgency" />}
            {parsed.repeat && <span>Repeats {parsed.repeat}</span>}
            {parsed.owners.map((name) => (
              <OwnerChip key={name} name={name} />
            ))}
          </>
        ) : (
          <span>Try a date, !priority, @owner or “every week”.</span>
        )}
      </div>
    </form>
  );
}
