"use client";

import { useState } from "react";
import { ChevronDown, History, Keyboard, Mic, Trash2, Upload } from "lucide-react";
import type { Note, Task } from "@/lib/types";
import { formatTimestamp } from "@/lib/format";

const SOURCE_META: Record<Note["source"], { label: string; icon: typeof Mic }> = {
  live: { label: "Live recording", icon: Mic },
  upload: { label: "Uploaded audio", icon: Upload },
  typed: { label: "Typed note", icon: Keyboard },
};

export function NotesHistory({
  notes,
  tasks,
  onDelete,
}: {
  notes: Note[];
  tasks: Task[];
  onDelete: (id: string) => Promise<void>;
}) {
  if (notes.length === 0) return null;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900">
      <h2 className="mb-3 flex items-center gap-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
        <History className="h-4 w-4 text-slate-400" />
        Note history
      </h2>
      <ul className="space-y-2">
        {notes.map((note) => (
          <NoteRow
            key={note.id}
            note={note}
            tasks={tasks.filter((t) => note.taskIds.includes(t.id))}
            onDelete={onDelete}
          />
        ))}
      </ul>
    </div>
  );
}

function NoteRow({
  note,
  tasks,
  onDelete,
}: {
  note: Note;
  tasks: Task[];
  onDelete: (id: string) => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const SourceIcon = SOURCE_META[note.source].icon;

  return (
    <li className="rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-800">
      <div className="flex items-start justify-between gap-2">
        <button onClick={() => setExpanded((v) => !v)} className="min-w-0 flex-1 text-left">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="flex items-center gap-1">
              <SourceIcon className="h-3 w-3" />
              {SOURCE_META[note.source].label}
            </span>
            <span>{formatTimestamp(note.createdAt)}</span>
          </div>
          <p className="mt-1 text-slate-700 dark:text-slate-300">{note.summary || "(no summary)"}</p>
        </button>

        <div className="flex flex-shrink-0 items-start gap-0.5">
          {confirmingDelete ? (
            <>
              <button
                onClick={() => onDelete(note.id)}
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
                onClick={() => setExpanded((v) => !v)}
                aria-label={expanded ? "Collapse" : "Expand"}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ChevronDown className={`h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`} />
              </button>
              <button
                onClick={() => setConfirmingDelete(true)}
                aria-label="Delete note"
                className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950/40"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {expanded && (
        <div className="animate-fade-in-up mt-2 space-y-2 border-t border-slate-100 pt-2 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400 whitespace-pre-wrap">{note.transcript}</p>
          {note.audioUrl && (
            <audio controls src={note.audioUrl} className="w-full">
              Your browser does not support audio playback.
            </audio>
          )}
          {tasks.length > 0 && (
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Tasks created:</p>
              <ul className="ml-4 list-disc text-xs text-slate-600 dark:text-slate-400">
                {tasks.map((t) => (
                  <li key={t.id}>{t.title}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </li>
  );
}
