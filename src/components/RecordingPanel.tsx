"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Keyboard, Loader2, Mic, Sparkles, Square, Upload } from "lucide-react";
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

const MODES: { key: Mode; label: string; icon: typeof Mic }[] = [
  { key: "live", label: "Live", icon: Mic },
  { key: "upload", label: "Upload", icon: Upload },
  { key: "typed", label: "Type", icon: Keyboard },
];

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
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900">
      <h2 className="mb-4 text-base font-semibold text-slate-900 dark:text-slate-100">Record a note</h2>

      <div className="mb-4 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 text-sm dark:bg-slate-800">
        {MODES.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => {
              if (stage === "recording") return;
              setMode(key);
              reset();
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 font-medium transition-colors ${
              mode === key
                ? "bg-white text-slate-900 shadow dark:bg-slate-700 dark:text-slate-100"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            <Icon className="h-4 w-4" />
            <span className="hidden sm:inline">{label}</span>
          </button>
        ))}
      </div>

      {mode === "live" && (
        <div className="mb-4">
          {stage !== "recording" ? (
            <button
              onClick={startRecording}
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-3 text-sm font-medium text-white transition-transform active:scale-[0.98] disabled:opacity-40"
            >
              <Mic className="h-4 w-4" />
              Start recording
            </button>
          ) : (
            <div className="space-y-2">
              <button
                onClick={stopRecording}
                className="animate-pulse-ring flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-medium text-white dark:bg-slate-100 dark:text-slate-900"
              >
                <Square className="h-4 w-4" fill="currentColor" />
                Stop recording
              </button>
              <p className="text-center text-xs text-slate-400">
                {formatSeconds(elapsedSeconds)} / {formatSeconds(MAX_RECORDING_SECONDS)} · auto-stops at the limit
              </p>
            </div>
          )}
        </div>
      )}

      {mode === "upload" && (
        <div className="mb-4">
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-200 px-4 py-6 text-center transition-colors hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600">
            <Upload className="h-5 w-5 text-slate-400" />
            <span className="text-sm text-slate-500 dark:text-slate-400">Tap to choose an audio file</span>
            <span className="text-xs text-slate-400">Up to {formatBytes(MAX_FILE_SIZE_BYTES)}</span>
            <input
              type="file"
              accept="audio/*"
              disabled={busy}
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
        </div>
      )}

      {mode === "typed" && stage !== "summarizing" && (
        <textarea
          rows={4}
          placeholder="Type your note here…"
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          className="mb-4 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        />
      )}

      {stage === "transcribing" && (
        <p className="mb-2 flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Transcribing…
        </p>
      )}
      {stage === "summarizing" && (
        <p className="mb-2 flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Summarizing &amp; creating tasks…
        </p>
      )}
      {error && <p className="mb-2 text-sm text-red-600">{error}</p>}

      {mode !== "typed" && stage === "ready" && (
        <div className="space-y-2">
          <textarea
            rows={4}
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <button
            onClick={() => summarizeAndCreate(transcript, mode === "live" ? "live" : "upload")}
            disabled={!transcript.trim()}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-transform active:scale-[0.98] disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900"
          >
            <Sparkles className="h-4 w-4" />
            Summarize &amp; create tasks
          </button>
        </div>
      )}

      {mode === "typed" && stage !== "summarizing" && (
        <button
          onClick={() => summarizeAndCreate(transcript, "typed")}
          disabled={!transcript.trim()}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-transform active:scale-[0.98] disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900"
        >
          <Sparkles className="h-4 w-4" />
          Summarize &amp; create tasks
        </button>
      )}

      {lastResult && (
        <div className="animate-fade-in-up mt-3 flex gap-2 rounded-xl bg-green-50 p-3 text-sm text-green-800 dark:bg-green-950/40 dark:text-green-300">
          <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0" />
          <div>
            <p className="font-medium">Saved — {lastResult.tasks.length} task(s) created</p>
            <p className="mt-1 text-xs opacity-90">{lastResult.note.summary}</p>
          </div>
        </div>
      )}
    </div>
  );
}
