"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Note, Task } from "@/lib/types";
import { ReminderBanner } from "@/components/ReminderBanner";
import { TaskList } from "@/components/TaskList";
import { RecordingPanel } from "@/components/RecordingPanel";
import { NotesHistory } from "@/components/NotesHistory";
import { NotificationSettings } from "@/components/NotificationSettings";

export function Dashboard({
  initialTasks,
  initialNotes,
  authEnabled,
}: {
  initialTasks: Task[];
  initialNotes: Note[];
  authEnabled: boolean;
}) {
  const router = useRouter();
  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [notes, setNotes] = useState<Note[]>(initialNotes);
  const [error, setError] = useState<string | null>(null);

  async function handleLogout() {
    await fetch("/api/logout", { method: "POST" });
    router.push("/login");
  }

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), 5000);
    return () => clearTimeout(timer);
  }, [error]);

  async function handleAdd(input: { title: string; dueDate: string | null }) {
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add task");
      setTasks((prev) => [...prev, data.task]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add task");
    }
  }

  async function handlePatch(id: string, patch: Partial<Task>) {
    const previous = tasks;
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
    try {
      const res = await fetch(`/api/tasks/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to update task");
      }
    } catch (err) {
      setTasks(previous);
      setError(err instanceof Error ? err.message : "Failed to update task");
    }
  }

  async function handleDelete(id: string) {
    const previous = tasks;
    setTasks((prev) => prev.filter((t) => t.id !== id));
    try {
      const res = await fetch(`/api/tasks/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to delete task");
      }
    } catch (err) {
      setTasks(previous);
      setError(err instanceof Error ? err.message : "Failed to delete task");
    }
  }

  async function handleDeleteNote(id: string) {
    const previous = notes;
    setNotes((prev) => prev.filter((n) => n.id !== id));
    try {
      const res = await fetch(`/api/notes/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to delete note");
      }
    } catch (err) {
      setNotes(previous);
      setError(err instanceof Error ? err.message : "Failed to delete note");
    }
  }

  function handleNoteCreated(note: Note, newTasks: Task[]) {
    setNotes((prev) => [note, ...prev]);
    setTasks((prev) => [...prev, ...newTasks]);
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <div className="mx-auto max-w-5xl px-4 py-8">
        <header className="mb-6 flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Task Manager</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Record or type a note and it&apos;s summarized into tasks with priority &amp; urgency set automatically.
            </p>
          </div>
          {authEnabled && (
            <button
              onClick={handleLogout}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Log out
            </button>
          )}
        </header>

        <div className="space-y-6">
          {error && (
            <div className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
              <span>{error}</span>
              <button onClick={() => setError(null)} className="font-medium hover:underline">
                Dismiss
              </button>
            </div>
          )}

          <ReminderBanner tasks={tasks} />

          <div className="grid gap-6 md:grid-cols-2">
            <div className="space-y-6">
              <TaskList tasks={tasks} onAdd={handleAdd} onPatch={handlePatch} onDelete={handleDelete} />
            </div>
            <div className="space-y-6">
              <RecordingPanel onNoteCreated={handleNoteCreated} />
              <NotificationSettings />
              <NotesHistory notes={notes} tasks={tasks} onDelete={handleDeleteNote} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
