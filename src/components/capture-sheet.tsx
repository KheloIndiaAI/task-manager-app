"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FileAudio, Keyboard, Loader2, Mic, Pause, Play, Sparkles, Square } from "lucide-react";
import { audioExtension, prepareAudio } from "@/lib/audio";
import { formatSeconds, formatTimestamp } from "@/lib/format";
import { discardRecording, loadSavedRecording, type SavedRecording } from "@/lib/recording-store";
import type { Note, NoteSource } from "@/lib/types";
import { useApp } from "./app-provider";
import { ReviewList } from "./review-list";
import { btn, field, Sheet } from "./ui";
import { MAX_RECORDING_SECONDS, useRecorder } from "./use-recorder";

const MODES = [
  { key: "live", label: "Record", icon: Mic },
  { key: "upload", label: "Upload", icon: FileAudio },
  { key: "typed", label: "Type", icon: Keyboard },
] as const;

interface PendingAudio {
  audio: Blob;
  name: string;
  source: NoteSource;
  /** Set when a safety copy is held on this device. */
  session: string | null;
}

const messageOf = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong. Try again.");

export function CaptureSheet({ onClose }: { onClose: () => void }) {
  const { addNote, retryNote, notes } = useApp();
  const [mode, setMode] = useState<NoteSource>("live");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState<PendingAudio | null>(null);
  const [recovered, setRecovered] = useState<SavedRecording | null>(null);
  const [noteId, setNoteId] = useState<string | null>(null);

  const recorder = useRecorder(({ audio, session }) => {
    void transcribe({ audio, name: `recording.${audioExtension(audio.type)}`, source: "live", session });
  });
  const recording = recorder.state !== "idle";
  const note: Note | null = notes.find((item) => item.id === noteId) ?? null;

  useEffect(() => {
    let current = true;
    loadSavedRecording().then(
      (saved) => current && setRecovered(saved),
      () => {}
    );
    return () => {
      current = false;
    };
  }, []);

  async function transcribe(item: PendingAudio) {
    setPending(item);
    setRecovered(null);
    setError("");
    setMode(item.source);
    try {
      setBusy("Preparing the audio…");
      const files = await prepareAudio(item.audio, item.name);
      const parts: string[] = [];
      for (const [index, file] of files.entries()) {
        setBusy(files.length > 1 ? `Transcribing part ${index + 1} of ${files.length}…` : "Transcribing…");
        const form = new FormData();
        form.append("file", file);
        const res = await fetch("/api/transcribe", { method: "POST", body: form });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error ?? "Transcription didn't work. Try again in a moment.");
        if (data.transcript) parts.push(data.transcript);
      }
      if (parts.length === 0) throw new Error("No speech was heard in that audio.");
      setText(parts.join("\n"));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy("");
    }
  }

  async function save(findTasks: boolean) {
    setError("");
    setBusy(findTasks ? "Finding tasks…" : "Saving…");
    try {
      const saved = await addNote(text.trim(), mode, findTasks);
      if (pending?.session) await discardRecording(pending.session).catch(() => {});
      setPending(null);
      if (findTasks) setNoteId(saved.id);
      else onClose();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy("");
    }
  }

  async function dropPending() {
    if (pending?.session) await discardRecording(pending.session).catch(() => {});
    setPending(null);
    setText("");
    setError("");
  }

  async function begin() {
    setError("");
    try {
      await recorder.start();
    } catch {
      setError("The microphone isn't available. Allow it for this site in your browser, then try again.");
    }
  }

  const canClose = () => {
    if (recording) {
      setError("Finish or discard the recording before closing.");
      return false;
    }
    if (busy) return false;
    return note || !text.trim() || window.confirm("Close without saving this note?");
  };

  if (note) {
    return (
      <Sheet title={note.status === "review" ? "Review tasks" : "Note saved"} onClose={onClose}>
        {note.summary && <p className="mb-4 text-sm leading-6 text-muted">{note.summary}</p>}
        {note.engagementIds.length > 0 && (
          <p className="mb-4 text-sm text-accent-ink">
            Added {note.engagementIds.length} {note.engagementIds.length === 1 ? "entry" : "entries"} to the{" "}
            <Link href="/engagement" onClick={onClose} className="underline underline-offset-4">
              Engagement sheet
            </Link>
            .
          </p>
        )}
        {note.status === "review" && <ReviewList note={note} onFinished={onClose} />}
        {note.status === "sorted" && (
          <>
            <p>
              {note.engagementIds.length > 0 ? "No further tasks were found in this note." : "No tasks were found in this note."}{" "}
              It&apos;s saved under Notes.
            </p>
            <button type="button" className={`${btn.primary} mt-4`} onClick={onClose}>
              Close
            </button>
          </>
        )}
        {note.status === "failed" && (
          <div role="alert">
            <p className="text-danger">{note.error}</p>
            <button
              type="button"
              className={`${btn.primary} mt-4`}
              disabled={Boolean(busy)}
              onClick={async () => {
                setBusy("retry");
                await retryNote(note.id);
                setBusy("");
              }}
            >
              {busy ? "Finding tasks…" : "Try again"}
            </button>
          </div>
        )}
      </Sheet>
    );
  }

  const showText = mode === "typed" || Boolean(text);

  return (
    <Sheet title="New note" onClose={onClose} canClose={() => Boolean(canClose())}>
      {recovered && !recording && !busy && !text && (
        <div className="mb-4 rounded-xl bg-warn-soft p-3 text-sm">
          <p className="font-medium text-warn">
            A recording from {formatTimestamp(new Date(recovered.startedAt).toISOString())} wasn&apos;t finished.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              className={btn.secondary}
              onClick={() =>
                void transcribe({
                  audio: recovered.audio,
                  name: `recording.${audioExtension(recovered.audio.type)}`,
                  source: "live",
                  session: recovered.session,
                })
              }
            >
              Use it
            </button>
            <button
              type="button"
              className={btn.ghost}
              onClick={() => {
                void discardRecording(recovered.session).catch(() => {});
                setRecovered(null);
              }}
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {!recording && !busy && !text && !pending && (
        <div className="mb-5 grid grid-cols-3 gap-1 rounded-xl bg-raised p-1">
          {MODES.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              aria-pressed={mode === key}
              onClick={() => {
                setMode(key);
                setError("");
              }}
              className="flex min-h-11 items-center justify-center gap-2 rounded-lg text-sm font-medium text-muted aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-sm"
            >
              <Icon className="h-4 w-4" aria-hidden /> {label}
            </button>
          ))}
        </div>
      )}

      {mode === "live" && !text && !busy && !pending && (
        <div className="flex flex-col items-center gap-5 py-6 text-center">
          <button
            type="button"
            aria-label={recording ? "Finish recording" : "Start recording"}
            onClick={recording ? recorder.stop : () => void begin()}
            className={`flex h-24 w-24 items-center justify-center rounded-full transition-[box-shadow] duration-100 ${
              recording ? "bg-danger text-surface" : "bg-accent text-on-accent"
            }`}
            style={{ boxShadow: recording ? `0 0 0 ${4 + recorder.level * 22}px var(--c-danger-soft)` : undefined }}
          >
            {recording ? <Square className="h-8 w-8" fill="currentColor" aria-hidden /> : <Mic className="h-9 w-9" aria-hidden />}
          </button>
          {recording ? (
            <>
              <p className="text-3xl font-semibold tabular-nums">{formatSeconds(recorder.seconds)}</p>
              <p className="text-sm text-muted">
                {recorder.state === "paused" ? "Paused" : "Recording"}. Stops at {formatSeconds(MAX_RECORDING_SECONDS)}. Keep
                the screen on.
              </p>
              {recorder.unsaved && (
                <p className="text-sm text-warn">This browser can&apos;t keep a safety copy, so don&apos;t close the tab.</p>
              )}
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  className={`${btn.secondary} min-h-11`}
                  onClick={recorder.state === "paused" ? recorder.resume : recorder.pause}
                >
                  {recorder.state === "paused" ? (
                    <Play className="h-4 w-4" aria-hidden />
                  ) : (
                    <Pause className="h-4 w-4" aria-hidden />
                  )}
                  {recorder.state === "paused" ? "Resume" : "Pause"}
                </button>
                <button type="button" className={`${btn.primary} min-h-11`} onClick={recorder.stop}>
                  Finish
                </button>
                <button
                  type="button"
                  className={`${btn.danger} min-h-11`}
                  onClick={() => window.confirm("Discard this recording?") && recorder.cancel()}
                >
                  Discard
                </button>
              </div>
            </>
          ) : (
            <p className="max-w-xs text-sm leading-6 text-muted">
              Say what needs doing, who it&apos;s for and by when. If other people are speaking, ask them before you record.
            </p>
          )}
        </div>
      )}

      {mode === "upload" && !text && !busy && !pending && (
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-line-strong px-4 py-10 text-center focus-within:border-accent hover:bg-raised">
          <FileAudio className="h-8 w-8 text-accent-ink" aria-hidden />
          <span className="font-medium">Choose an audio file</span>
          <span className="text-sm text-muted">Up to 90 minutes or 150MB. Long files are sent in parts.</span>
          <input
            type="file"
            accept="audio/*,video/mp4,video/webm"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void transcribe({ audio: file, name: file.name, source: "upload", session: null });
            }}
          />
        </label>
      )}

      {busy && (
        <p role="status" className="flex items-center justify-center gap-2 py-10 text-muted">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> {busy}
        </p>
      )}

      {error && (
        <p role="alert" className="my-3 rounded-lg bg-danger-soft p-3 text-sm text-danger">
          {error}
        </p>
      )}

      {pending && !text && !busy && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btn.primary} onClick={() => void transcribe(pending)}>
            Try again
          </button>
          <a
            className={btn.secondary}
            href="#"
            onClick={(event) => {
              event.preventDefault();
              const url = URL.createObjectURL(pending.audio);
              const link = document.createElement("a");
              link.href = url;
              link.download = pending.name;
              link.click();
              setTimeout(() => URL.revokeObjectURL(url), 10_000);
            }}
          >
            Save the audio
          </a>
          <button type="button" className={btn.danger} onClick={() => void dropPending()}>
            Discard
          </button>
        </div>
      )}

      {showText && !busy && (
        <div>
          <label htmlFor="note-text" className="mb-1 block text-sm font-medium">
            {mode === "typed" ? "Your note" : "Check what was heard"}
          </label>
          <textarea
            id="note-text"
            rows={10}
            maxLength={60_000}
            value={text}
            placeholder={mode === "typed" ? "Call the contractor about the delay. Asha sends drawings by Friday." : ""}
            onChange={(event) => setText(event.target.value)}
            className={`${field} text-base leading-6`}
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className={`${btn.primary} min-h-11`}
              disabled={!text.trim()}
              onClick={() => void save(true)}
            >
              <Sparkles className="h-4 w-4" aria-hidden /> Find tasks
            </button>
            <button
              type="button"
              className={`${btn.secondary} min-h-11`}
              disabled={!text.trim()}
              onClick={() => void save(false)}
            >
              Save as a note only
            </button>
          </div>
          <p className="mt-3 text-xs leading-5 text-muted">
            Audio and text are sent to Groq to be read. Recordings aren&apos;t kept after the note is saved.
          </p>
        </div>
      )}
    </Sheet>
  );
}
