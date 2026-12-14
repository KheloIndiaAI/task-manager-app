"use client";

import { useEffect, useRef, useState, type DragEvent } from "react";
import { FileAudio, Loader2, Mic, Pause, Play, Sparkles, Square } from "lucide-react";
import { audioExtension, prepareAudio } from "@/lib/audio";
import { formatSeconds, formatTimestamp } from "@/lib/format";
import { discardRecording, loadSavedRecording, type SavedRecording } from "@/lib/recording-store";
import { useApp } from "./app-provider";
import { btn, field } from "./ui";
import { MAX_RECORDING_SECONDS, useRecorder } from "./use-recorder";

interface PendingAudio {
  audio: Blob;
  name: string;
  /** Set when a safety copy of a recording is held on this device. */
  session: string | null;
}

const ACCEPT = "audio/*,video/mp4,video/webm";
const messageOf = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong. Try again.");
const isAudio = (file: File) => !file.type || file.type.startsWith("audio/") || file.type === "video/mp4" || file.type === "video/webm";

/**
 * Type, record or upload: what is heard fills the text box to be checked, and "Add to sheet"
 * sends the text to be read. The meetings, calls and travel found go straight onto the sheet.
 */
export function CapturePanel() {
  const { addFromText } = useApp();
  const [text, setText] = useState("");
  const [adding, setAdding] = useState(false);
  const [transcribing, setTranscribing] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState<PendingAudio | null>(null);
  // Safety copies of what was heard, dropped once the text they became is on the sheet.
  const [heard, setHeard] = useState<string[]>([]);
  const [recovered, setRecovered] = useState<SavedRecording | null>(null);
  const [dragging, setDragging] = useState(false);
  const textbox = useRef<HTMLTextAreaElement>(null);

  const recorder = useRecorder(({ audio, session }) => {
    void transcribe({ audio, name: `recording.${audioExtension(audio.type)}`, session });
  });
  const recording = recorder.state !== "idle";
  const audioBusy = recording || Boolean(transcribing);

  useEffect(() => {
    let current = true;
    loadSavedRecording().then(
      (saved) => current && setRecovered(saved),
      () => {}
    );
    // The "New note" shortcut on an installed app's icon still opens /engagement?capture=1.
    if (new URLSearchParams(window.location.search).has("capture")) {
      window.history.replaceState(null, "", window.location.pathname);
      textbox.current?.focus();
    }
    return () => {
      current = false;
    };
  }, []);

  async function transcribe(item: PendingAudio) {
    setPending(item);
    setRecovered(null);
    setError("");
    setNotice("");
    try {
      setTranscribing("Preparing the audio…");
      const files = await prepareAudio(item.audio, item.name);
      const parts: string[] = [];
      for (const [index, file] of files.entries()) {
        setTranscribing(files.length > 1 ? `Listening to part ${index + 1} of ${files.length}…` : "Listening…");
        const form = new FormData();
        form.append("file", file);
        const res = await fetch("/api/transcribe", { method: "POST", body: form });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error ?? "Transcription didn't work. Try again in a moment.");
        if (data.transcript) parts.push(data.transcript);
      }
      if (parts.length === 0) throw new Error("No speech was heard in that audio.");
      const transcript = parts.join("\n");
      setText((current) => (current.trim() ? `${current.trimEnd()}\n\n${transcript}` : transcript));
      if (item.session) setHeard((sessions) => [...sessions, item.session as string]);
      setPending(null);
      setNotice("Check what was heard, then add it to the sheet.");
      textbox.current?.focus();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setTranscribing("");
    }
  }

  async function add() {
    if (!text.trim() || adding) return;
    setAdding(true);
    setError("");
    setNotice("");
    try {
      const { added, skipped, contacts } = await addFromText(text.trim());
      if (added.length === 0 && skipped === 0 && contacts.length === 0) {
        setNotice("No meetings, calls or travel with a date were found in that, so nothing was added.");
        return;
      }
      if (added.length === 0 && skipped > 0) setNotice("All of that is on the sheet already, so nothing new was added.");
      setText("");
      await Promise.all(heard.map((session) => discardRecording(session).catch(() => {})));
      setHeard([]);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setAdding(false);
    }
  }

  async function dropPending() {
    if (pending?.session) await discardRecording(pending.session).catch(() => {});
    setPending(null);
    setError("");
  }

  async function begin() {
    setError("");
    setNotice("");
    try {
      await recorder.start();
    } catch {
      setError("The microphone isn't available. Allow it for this site in your browser, then try again.");
    }
  }

  function upload(file: File | undefined) {
    if (!file) return;
    if (!isAudio(file)) {
      setError(`${file.name} isn't an audio file. Choose a recording such as MP3, M4A, WAV or WebM.`);
      return;
    }
    void transcribe({ audio: file, name: file.name, session: null });
  }

  const onDrag = (event: DragEvent, over: boolean) => {
    event.preventDefault();
    if (!audioBusy) setDragging(over);
  };

  return (
    <section
      aria-labelledby="capture-title"
      className="no-print flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 min-[960px]:max-h-[calc(100dvh-4rem)] min-[960px]:overflow-y-auto"
    >
      <h2 id="capture-title" className="font-semibold">
        Add to the sheet
      </h2>

      {recovered && !audioBusy && (
        <div className="rounded-xl bg-warn-soft p-3 text-sm">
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

      <label htmlFor="capture-text" className="sr-only">
        Type or paste a note
      </label>
      <textarea
        id="capture-text"
        ref={textbox}
        rows={2}
        maxLength={60_000}
        value={text}
        aria-describedby="capture-tip"
        placeholder={"Type or paste a note, such as:\nMeeting with ED Finance on 9 Dec at 4 PM, Shastri Bhawan\nStudy visit to Bengaluru, 26 to 30 Dec"}
        onChange={(event) => {
          setText(event.target.value);
          setNotice("");
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            void add();
          }
        }}
        className={`${field} min-h-20 resize-y text-base leading-6 sm:min-h-28 min-[960px]:min-h-40 min-[960px]:text-[15px]`}
      />
      <p id="capture-tip" className="-mt-1 text-xs leading-5 text-muted">
        Start a line with <span className="font-semibold text-ink">Footer</span> to put it in the box at the bottom of the
        sheet, worded as you type it.
      </p>
      <button type="button" className={`${btn.primary} min-h-11`} disabled={!text.trim() || adding} onClick={() => void add()}>
        {adding ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="h-4 w-4" aria-hidden />}
        {adding ? "Adding…" : "Add to sheet"}
      </button>

      <div aria-live="polite" className="empty:-mt-3">
        {error && (
          <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
            {error}
          </p>
        )}
        {notice && !error && <p className="text-sm text-muted">{notice}</p>}
      </div>

      {transcribing ? (
        <p role="status" className="flex min-h-28 items-center justify-center gap-2 rounded-xl bg-raised text-sm text-muted">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> {transcribing}
        </p>
      ) : pending ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btn.primary} onClick={() => void transcribe(pending)}>
            Try again
          </button>
          <button
            type="button"
            className={btn.secondary}
            onClick={() => {
              const url = URL.createObjectURL(pending.audio);
              const link = document.createElement("a");
              link.href = url;
              link.download = pending.name;
              link.click();
              setTimeout(() => URL.revokeObjectURL(url), 10_000);
            }}
          >
            Save the audio
          </button>
          <button type="button" className={btn.danger} onClick={() => void dropPending()}>
            Discard
          </button>
        </div>
      ) : recording ? (
        <div className="rounded-xl border border-line p-3">
          <div className="flex items-center gap-3">
            <span
              aria-hidden
              className="h-3 w-3 shrink-0 rounded-full bg-danger transition-[box-shadow] duration-100"
              style={{ boxShadow: recorder.state === "paused" ? undefined : `0 0 0 ${2 + recorder.level * 8}px var(--c-danger-soft)` }}
            />
            <p className="flex-1 text-sm">
              <span className="font-semibold tabular-nums">{formatSeconds(recorder.seconds)}</span>{" "}
              <span className="text-muted">
                {recorder.state === "paused" ? "Paused" : "Recording"}. Stops at {formatSeconds(MAX_RECORDING_SECONDS)}.
              </span>
            </p>
          </div>
          {recorder.unsaved && (
            <p className="mt-2 text-sm text-warn">This browser can&apos;t keep a safety copy, so don&apos;t close the tab.</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={btn.primary} onClick={recorder.stop}>
              <Square className="h-3.5 w-3.5" fill="currentColor" aria-hidden /> Finish
            </button>
            <button type="button" className={btn.secondary} onClick={recorder.state === "paused" ? recorder.resume : recorder.pause}>
              {recorder.state === "paused" ? <Play className="h-4 w-4" aria-hidden /> : <Pause className="h-4 w-4" aria-hidden />}
              {recorder.state === "paused" ? "Resume" : "Pause"}
            </button>
            <button
              type="button"
              className={btn.danger}
              onClick={() => window.confirm("Discard this recording?") && recorder.cancel()}
            >
              Discard
            </button>
          </div>
        </div>
      ) : (
        // Side by side on a phone, so the sheet starts higher up; stacked beside the sheet on wide screens.
        <div className="grid grid-cols-2 gap-2 min-[960px]:grid-cols-1">
          <p aria-hidden className="col-span-2 flex items-center gap-3 text-xs text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line max-[959px]:hidden min-[960px]:col-span-1">
            or from audio
          </p>
          <button type="button" className={`${btn.secondary} min-h-12 min-[960px]:min-h-11`} onClick={() => void begin()}>
            <Mic className="h-4 w-4" aria-hidden />
            <span>
              Record<span className="max-[959px]:hidden"> audio</span>
            </span>
          </button>
          <label
            onDragEnter={(event) => onDrag(event, true)}
            onDragOver={(event) => onDrag(event, true)}
            onDragLeave={(event) => onDrag(event, false)}
            onDrop={(event) => {
              onDrag(event, false);
              upload(event.dataTransfer.files[0]);
            }}
            data-dragging={dragging || undefined}
            className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-line-strong px-3 text-center text-sm font-medium transition-colors focus-within:border-accent hover:bg-raised data-dragging:border-accent data-dragging:bg-accent-soft min-[960px]:flex-col min-[960px]:gap-1 min-[960px]:rounded-xl min-[960px]:py-3"
          >
            <FileAudio className="h-4 w-4 shrink-0 text-accent-ink min-[960px]:h-6 min-[960px]:w-6" aria-hidden />
            <span className="min-[960px]:hidden">Upload</span>
            <span className="hidden min-[960px]:inline">
              <span className="pointer-fine:hidden">Upload an audio file</span>
              <span className="hidden pointer-fine:inline">
                Drop an audio file here, or <span className="text-accent-ink underline underline-offset-4">choose one</span>
              </span>
            </span>
            <span className="hidden text-xs font-normal text-muted min-[960px]:inline">Up to 90 minutes or 150MB</span>
            <input
              type="file"
              accept={ACCEPT}
              className="sr-only"
              onChange={(event) => {
                upload(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </label>
        </div>
      )}

      <p className="text-xs leading-5 text-muted">
        Audio and text are sent to Groq to be read, and recordings aren&apos;t kept. Ask people before recording them.
      </p>
    </section>
  );
}
