"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CalendarDays, ListChecks, LogOut } from "lucide-react";
import type { Note, Task } from "@/lib/types";
import { ReminderBanner } from "@/components/ReminderBanner";
import { TaskList } from "@/components/TaskList";
import { RecordingPanel } from "@/components/RecordingPanel";
import { NotesHistory } from "@/components/NotesHistory";
import { NotificationSettings } from "@/components/NotificationSettings";
import { Toast } from "@/components/Toast";
import { formatDueDate } from "@/lib/format";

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

  const openTasks = tasks.filter((t) => t.status !== "done");
  const dueTodayCount = openTasks.filter((t) => formatDueDate(t.dueDate).tone === "today").length;
  const overdueCount = openTasks.filter((t) => formatDueDate(t.dueDate).tone === "overdue").length;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      {error && <Toast message={error} onDismiss={() => setError(null)} />}

      <header className="safe-top sticky top-0 z-10 border-b border-slate-200/80 bg-slate-50/80 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/80">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">
              <ListChecks className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold leading-tight text-slate-900 dark:text-slate-100">
                Task Manager
              </h1>
              <p className="hidden truncate text-xs text-slate-500 sm:block dark:text-slate-400">
                Record a note — it&apos;s summarized into prioritized tasks.
              </p>
            </div>
          </div>
          {authEnabled && (
            <button
              onClick={handleLogout}
              aria-label="Log out"
              className="flex flex-shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 sm:px-3 sm:py-1.5 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Log out</span>
            </button>
          )}
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6 sm:py-8">
        <div className="space-y-5 sm:space-y-6">
          {(openTasks.length > 0 || dueTodayCount > 0 || overdueCount > 0) && (
            <div className="flex flex-wrap gap-2">
              <StatPill icon={ListChecks} label="open" value={openTasks.length} />
              {dueTodayCount > 0 && (
                <StatPill icon={CalendarDays} label="due today" value={dueTodayCount} tone="warn" />
              )}
              {overdueCount > 0 && <StatPill icon={AlertCircle} label="overdue" value={overdueCount} tone="danger" />}
            </div>
          )}

          <ReminderBanner tasks={tasks} />

          <div className="grid gap-5 sm:gap-6 lg:grid-cols-2">
            <div className="space-y-5 sm:space-y-6">
              <TaskList tasks={tasks} onAdd={handleAdd} onPatch={handlePatch} onDelete={handleDelete} />
            </div>
            <div className="space-y-5 sm:space-y-6">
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

function StatPill({
  icon: Icon,
  label,
  value,
  tone = "neutral",
}: {
  icon: typeof ListChecks;
  label: string;
  value: number;
  tone?: "neutral" | "warn" | "danger";
}) {
  const toneClasses = {
    neutral: "bg-white text-slate-600 border-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-800",
    warn: "bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-900",
    danger: "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900",
  }[tone];

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium ${toneClasses}`}>
      <Icon className="h-3.5 w-3.5" />
      <strong className="font-semibold">{value}</strong> {label}
    </span>
  );
}
