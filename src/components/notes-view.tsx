"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarClock, FileAudio, Keyboard, Mic, RefreshCw, Trash2 } from "lucide-react";
import { formatDay } from "@/lib/dates";
import { formatTimestamp } from "@/lib/format";
import { STATUS_LABEL, type Note } from "@/lib/types";
import { useApp } from "./app-provider";
import { ReviewList } from "./review-list";
import { btn, card, Empty } from "./ui";

const SOURCE = {
  live: { label: "Recording", icon: Mic },
  upload: { label: "Uploaded audio", icon: FileAudio },
  typed: { label: "Typed", icon: Keyboard },
};

function NoteCard({ note }: { note: Note }) {
  const { tasks, engagements, retryNote, deleteNote, setOpenTaskId } = useApp();
  const [finding, setFinding] = useState(false);
  const { label, icon: Icon } = SOURCE[note.source];
  const linked = tasks.filter((task) => task.noteId === note.id || note.taskIds.includes(task.id));
  const linkedEngagements = engagements.filter(
    (engagement) => engagement.noteId === note.id || note.engagementIds.includes(engagement.id)
  );

  return (
    <article id={`note-${note.id}`} className={`${card} scroll-mt-6 target:border-accent`}>
      <p className="flex items-center gap-2 text-sm text-muted">
        <Icon className="h-4 w-4" aria-hidden /> {label}, {formatTimestamp(note.createdAt)}
      </p>
      <p className="mt-2 whitespace-pre-wrap break-words leading-6">
        {note.summary || (note.transcript.length > 280 ? `${note.transcript.slice(0, 280)}…` : note.transcript)}
      </p>

      {note.status === "failed" && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {note.error}
        </p>
      )}
      {note.suggestions.length > 0 && (
        <div className="mt-4">
          <h2 className="mb-2 font-semibold">Review {note.suggestions.length === 1 ? "1 task" : `${note.suggestions.length} tasks`}</h2>
          <ReviewList key={note.suggestions[0].id} note={note} />
        </div>
      )}

      {linked.length > 0 && (
        <ul className="mt-3 space-y-1">
          {linked.map((task) => (
            <li key={task.id}>
              <button
                type="button"
                onClick={() => setOpenTaskId(task.id)}
                className="flex min-h-9 w-full items-center justify-between gap-3 rounded-lg px-2 text-left text-sm hover:bg-raised"
              >
                <span className="min-w-0 break-words font-medium">{task.title}</span>
                <span className="shrink-0 text-muted">{STATUS_LABEL[task.status]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {linkedEngagements.length > 0 && (
        <div className="mt-3">
          <Link
            href="/engagement"
            className="mb-1 flex items-center gap-2 px-2 text-xs font-medium text-muted hover:text-ink"
          >
            <CalendarClock className="h-3.5 w-3.5" aria-hidden /> Added to the Engagement sheet
          </Link>
          <ul className="space-y-1">
            {linkedEngagements.map((engagement) => (
              <li key={engagement.id} className="flex min-h-9 items-center justify-between gap-3 rounded-lg px-2 text-sm">
                <span className="min-w-0 break-words font-medium">{engagement.subject}</span>
                <span className="shrink-0 text-muted">{engagement.date ? formatDay(engagement.date) : "Unscheduled"}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(note.summary || note.transcript.length > 280) && (
        <details className="mt-3 text-sm">
          <summary className="min-h-9 py-2 font-medium text-accent-ink">Full text</summary>
          <p className="whitespace-pre-wrap break-words leading-6 text-muted">{note.transcript}</p>
        </details>
      )}

      <div className="mt-3 flex flex-wrap justify-end gap-1 border-t border-line pt-2">
        {(note.status === "failed" || note.status === "plain") && (
          <button
            type="button"
            className={btn.ghost}
            disabled={finding}
            onClick={async () => {
              setFinding(true);
              await retryNote(note.id);
              setFinding(false);
            }}
          >
            <RefreshCw className={`h-4 w-4 ${finding ? "animate-spin" : ""}`} aria-hidden />
            {finding ? "Finding tasks…" : "Find tasks"}
          </button>
        )}
        <button
          type="button"
          className={btn.danger}
          onClick={() => window.confirm("Delete this note for good? Its tasks stay.") && void deleteNote(note.id)}
        >
          <Trash2 className="h-4 w-4" aria-hidden /> Delete
        </button>
      </div>
    </article>
  );
}

export function NotesView() {
  const { notes, setCaptureOpen } = useApp();
  const ordered = [...notes].sort((a, b) => Number(b.suggestions.length > 0) - Number(a.suggestions.length > 0));

  return (
    <div className="mx-auto max-w-3xl">
      <header className="mb-5 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Notes</h1>
        <button type="button" className={btn.primary} onClick={() => setCaptureOpen(true)}>
          <Mic className="h-4 w-4" aria-hidden /> New note
        </button>
      </header>
      {ordered.length === 0 ? (
        <Empty title="No notes yet">
          <p>Record a meeting or a thought. Suggested tasks wait here until you accept them.</p>
        </Empty>
      ) : (
        <div className="space-y-4">
          {ordered.map((note) => (
            <NoteCard key={note.id} note={note} />
          ))}
        </div>
      )}
    </div>
  );
}
