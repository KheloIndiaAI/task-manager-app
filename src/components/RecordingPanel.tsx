"use client";

import { useEffect, useRef, useState } from "react";
import type { Note, NoteSource, Task } from "@/lib/types";

type Mode = "live" | "upload" | "typed";
type Stage = "idle" | "recording" | "transcribing" | "ready" | "summarizing" | "error";

interface Props {
  onNoteCreated: (note: Note, tasks: Task[]) => void;
}

// Groq's free-tier transcription endpoint caps request size around 25MB;
// stay comfortably under that and cap recording length so it's never hit.
const MAX_FILE_SIZE_BYTES = 24 * 1024 * 1024;
const MAX_RECORDING_SECONDS = 600;

function formatBytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

function formatSeconds(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function RecordingPanel({ onNoteCreated }: Props) {
  const [mode, setMode] = useState<Mode>("live");
  const [stage, setStage] = useState<Stage>("idle");
  const [transcript, setTranscript] = useState("");
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<{ note: Note; tasks: Task[] } | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  function reset() {
    setStage("idle");
    setTranscript("");
    setAudioUrl(null);
    setError(null);
    setLastResult(null);
  }

  async function transcribeBlob(blob: Blob, filename: string) {
    if (blob.size > MAX_FILE_SIZE_BYTES) {
      setError(
        `That recording is ${formatBytes(blob.size)}, over the ${formatBytes(MAX_FILE_SIZE_BYTES)} limit. Try a shorter one.`
      );
      setStage("error");
      return;
    }
    setStage("transcribing");
    setError(null);
    try {
      const form = new FormData();
      form.append("file", blob, filename);
      const res = await fetch("/api/transcribe", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Transcription failed");
      setTranscript(data.transcript);
      setAudioUrl(data.audioUrl ?? null);
      setStage("ready");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Transcription failed");
      setStage("error");
    }
  }

  async function startRecording() {
    setError(null);
    setLastResult(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (timerRef.current) clearInterval(timerRef.current);
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        await transcribeBlob(blob, "live-recording.webm");
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setStage("recording");
      setElapsedSeconds(0);
      timerRef.current = setInterval(() => {
        setElapsedSeconds((prev) => {
          const next = prev + 1;
          if (next >= MAX_RECORDING_SECONDS) stopRecording();
          return next;
        });
      }, 1000);
    } catch {
      setError("Couldn't access the microphone. Check your browser's permission for this site.");
      setStage("error");
    }
  }

  function stopRecording() {
    mediaRecorderRef.current?.stop();
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setLastResult(null);
    await transcribeBlob(file, file.name);
  }

  async function summarizeAndCreate(text: string, source: NoteSource) {
    setStage("summarizing");
    setError(null);
    try {
      const res = await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript: text, source, audioUrl }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to summarize");
      setLastResult({ note: data.note, tasks: data.tasks });
      onNoteCreated(data.note, data.tasks);
      setStage("idle");
      setTranscript("");
      setAudioUrl(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to summarize");
      setStage("error");
    }
  }

  const busy = stage === "transcribing" || stage === "summarizing";

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <h2 className="mb-3 text-base font-semibold text-slate-900 dark:text-slate-100">Record a note</h2>

      <div className="mb-3 flex gap-1 rounded-md bg-slate-100 p-1 text-sm dark:bg-slate-800">
        {([
          ["live", "🎙️ Live"],
          ["upload", "📁 Upload audio"],
          ["typed", "⌨️ Type"],
        ] as [Mode, string][]).map(([m, label]) => (
          <button
            key={m}
            onClick={() => {
              if (stage === "recording") return;
              setMode(m);
              reset();
            }}
            className={`flex-1 rounded px-2 py-1.5 ${mode === m ? "bg-white shadow dark:bg-slate-700" : "text-slate-500"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === "live" && (
        <div className="mb-3">
          {stage !== "recording" ? (
            <button
              onClick={startRecording}
              disabled={busy}
              className="w-full rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
            >
              ● Start recording
            </button>
          ) : (
            <div className="space-y-1">
              <button
                onClick={stopRecording}
                className="w-full animate-pulse rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white dark:bg-slate-100 dark:text-slate-900"
              >
                ■ Stop recording
              </button>
              <p className="text-center text-xs text-slate-400">
                {formatSeconds(elapsedSeconds)} / {formatSeconds(MAX_RECORDING_SECONDS)} (auto-stops at the limit)
              </p>
            </div>
          )}
        </div>
      )}

      {mode === "upload" && (
        <div className="mb-3">
          <input
            type="file"
            accept="audio/*"
            disabled={busy}
            onChange={handleFileChange}
            className="block w-full text-sm text-slate-600 dark:text-slate-300"
          />
          <p className="mt-1 text-xs text-slate-400">Up to {formatBytes(MAX_FILE_SIZE_BYTES)}.</p>
        </div>
      )}

      {mode === "typed" && stage !== "summarizing" && (
        <textarea
          rows={4}
          placeholder="Type your note here…"
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          className="mb-3 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        />
      )}

      {stage === "transcribing" && <p className="text-sm text-slate-500">Transcribing…</p>}
      {stage === "summarizing" && <p className="text-sm text-slate-500">Summarizing & creating tasks…</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {mode !== "typed" && stage === "ready" && (
        <div className="space-y-2">
          <textarea
            rows={4}
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <button
            onClick={() => summarizeAndCreate(transcript, mode === "live" ? "live" : "upload")}
            disabled={!transcript.trim()}
            className="w-full rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900"
          >
            Summarize & create tasks
          </button>
        </div>
      )}

      {mode === "typed" && stage !== "summarizing" && (
        <button
          onClick={() => summarizeAndCreate(transcript, "typed")}
          disabled={!transcript.trim()}
          className="w-full rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900"
        >
          Summarize & create tasks
        </button>
      )}

      {lastResult && (
        <div className="mt-3 rounded-md bg-green-50 p-3 text-sm text-green-800 dark:bg-green-950/40 dark:text-green-300">
          <p className="font-medium">Saved — {lastResult.tasks.length} task(s) created</p>
          <p className="mt-1 text-xs opacity-90">{lastResult.note.summary}</p>
        </div>
      )}
    </div>
  );
}
