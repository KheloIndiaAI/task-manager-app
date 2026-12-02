"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { todayISO } from "@/lib/dates";
import type { AcceptedSuggestion } from "@/lib/note-actions";
import type { QuickAddResult } from "@/lib/quick-add";
import type { NewTask, Note, NoteSource, Task } from "@/lib/types";

interface ToastState {
  id: number;
  message: string;
  tone: "info" | "error";
  undo?: () => void;
}

interface AppState {
  tasks: Task[];
  deletedTasks: Task[];
  notes: Note[];
  owners: string[];
  today: string;
  authEnabled: boolean;
  toast: ToastState | null;
  dismissToast: () => void;
  openTask: Task | null;
  setOpenTaskId: (id: string | null) => void;
  captureOpen: boolean;
  setCaptureOpen: (open: boolean) => void;
  addTask: (input: QuickAddResult) => Promise<boolean>;
  patchTask: (id: string, patch: Partial<NewTask>, done?: string) => Promise<void>;
  deleteTask: (task: Task) => Promise<void>;
  restoreTask: (id: string) => Promise<void>;
  purgeTask: (id: string) => Promise<void>;
  addNote: (transcript: string, source: NoteSource, findTasks: boolean) => Promise<Note>;
  retryNote: (id: string) => Promise<void>;
  reviewNote: (id: string, accepted: AcceptedSuggestion[]) => Promise<boolean>;
  deleteNote: (id: string) => Promise<void>;
}

const AppContext = createContext<AppState | null>(null);

export function useApp(): AppState {
  const state = useContext(AppContext);
  if (!state) throw new Error("useApp must be used inside AppProvider");
  return state;
}

// Lets a background refresh tell whether a change overlapped it, so it never overwrites newer data.
let changesStarted = 0;
let changesRunning = 0;

async function api<T>(path: string, method: string, body?: unknown): Promise<T> {
  changesStarted++;
  changesRunning++;
  try {
    return await send<T>(path, method, body);
  } finally {
    changesRunning--;
  }
}

async function send<T>(path: string, method: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("You seem to be offline. Check your connection and try again.");
  }
  const data = await res.json().catch(() => null);
  if (res.status === 401) throw new Error("You've been logged out. Reload the page to log in.");
  if (!res.ok) throw new Error(data?.error ?? "Something went wrong. Try again.");
  return data as T;
}

const messageOf = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong. Try again.");
const byId = <T extends { id: string }>(list: T[], item: T) => list.map((x) => (x.id === item.id ? item : x));

export function AppProvider({
  initialTasks,
  initialNotes,
  initialToday,
  authEnabled,
  children,
}: {
  initialTasks: Task[];
  initialNotes: Note[];
  initialToday: string;
  authEnabled: boolean;
  children: ReactNode;
}) {
  const [allTasks, setAllTasks] = useState(initialTasks);
  const [notes, setNotes] = useState(initialNotes);
  const [today, setToday] = useState(initialToday);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [captureOpen, setCaptureOpen] = useState(false);
  const toastCount = useRef(0);
  const latestTasks = useRef(allTasks);

  useEffect(() => {
    latestTasks.current = allTasks;
  }, [allTasks]);

  const show = useCallback((message: string, undo?: () => void, tone: ToastState["tone"] = "info") => {
    setToast({ id: ++toastCount.current, message, tone, undo });
  }, []);
  const fail = useCallback((err: unknown) => show(messageOf(err), undefined, "error"), [show]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.undo || toast.tone === "error" ? 10_000 : 4_000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Keeps "today" right when the app is left open overnight, and picks up changes
  // made on another device when this tab comes back into view.
  useEffect(() => {
    const updateToday = () => setToday(todayISO());
    // Not router.refresh(): when that fails it reloads the page, which would end a recording.
    const onVisible = async () => {
      if (document.visibilityState !== "visible") return;
      updateToday();
      const before = changesStarted;
      try {
        const [{ tasks }, { notes: latestNotes }] = await Promise.all([
          send<{ tasks: Task[] }>("/api/tasks?deleted=1", "GET"),
          send<{ notes: Note[] }>("/api/notes", "GET"),
        ]);
        if (changesRunning > 0 || changesStarted !== before) return;
        setAllTasks(tasks);
        setNotes(latestNotes);
      } catch {
        // Offline or logged out. Keep what is on screen; the next change will say so.
      }
    };
    const timer = setInterval(updateToday, 60_000);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const actions = useMemo(() => {
    const patchTask: AppState["patchTask"] = async (id, patch, done) => {
      const before = latestTasks.current.find((task) => task.id === id);
      const expected: Partial<Task> = { ...patch };
      if (patch.status) expected.completedAt = patch.status === "done" ? new Date().toISOString() : null;
      setAllTasks((list) => list.map((task) => (task.id === id ? { ...task, ...expected } : task)));
      try {
        const change = await api<{ task: Task; created: Task | null; removedId: string | null }>(
          `/api/tasks/${id}`,
          "PATCH",
          patch
        );
        setAllTasks((list) => {
          const kept = byId(list, change.task).filter((task) => task.id !== change.removedId);
          return change.created ? [...kept, change.created] : kept;
        });
        if (done && before) {
          const previous = Object.fromEntries(
            Object.keys(patch).map((key) => [key, before[key as keyof Task]])
          ) as Partial<NewTask>;
          show(done, () => void patchTask(id, previous));
        }
      } catch (err) {
        if (before) setAllTasks((list) => byId(list, before));
        fail(err);
      }
    };

    const restoreTask: AppState["restoreTask"] = async (id) => {
      await patchTask(id, { deletedAt: null });
    };

    return {
      patchTask,
      restoreTask,
      addTask: async (input: QuickAddResult) => {
        try {
          const { task } = await api<{ task: Task }>("/api/tasks", "POST", input);
          setAllTasks((list) => [...list, task]);
          return true;
        } catch (err) {
          fail(err);
          return false;
        }
      },
      deleteTask: async (task: Task) => {
        setAllTasks((list) => byId(list, { ...task, deletedAt: new Date().toISOString() }));
        try {
          await api(`/api/tasks/${task.id}`, "DELETE");
          show(`Deleted “${task.title}”`, () => void restoreTask(task.id));
        } catch (err) {
          setAllTasks((list) => byId(list, task));
          fail(err);
        }
      },
      purgeTask: async (id: string) => {
        try {
          await api(`/api/tasks/${id}?permanent=1`, "DELETE");
          setAllTasks((list) => list.filter((task) => task.id !== id));
        } catch (err) {
          fail(err);
        }
      },
      addNote: async (transcript: string, source: NoteSource, findTasks: boolean) => {
        const { note } = await api<{ note: Note }>("/api/notes", "POST", { transcript, source, findTasks });
        setNotes((list) => [note, ...list]);
        return note;
      },
      retryNote: async (id: string) => {
        try {
          const { note } = await api<{ note: Note }>(`/api/notes/${id}/extract`, "POST");
          setNotes((list) => byId(list, note));
          if (note.status === "failed") show(note.error ?? "That didn't work.", undefined, "error");
        } catch (err) {
          fail(err);
        }
      },
      reviewNote: async (id: string, accepted: AcceptedSuggestion[]) => {
        try {
          const result = await api<{ note: Note; tasks: Task[] }>(`/api/notes/${id}/review`, "POST", { accepted });
          setNotes((list) => byId(list, result.note));
          setAllTasks((list) => [...list, ...result.tasks]);
          const count = result.tasks.length;
          show(count === 0 ? "Suggestions dismissed" : `Added ${count} ${count === 1 ? "task" : "tasks"}`);
          return true;
        } catch (err) {
          fail(err);
          return false;
        }
      },
      deleteNote: async (id: string) => {
        try {
          await api(`/api/notes/${id}`, "DELETE");
          setNotes((list) => list.filter((note) => note.id !== id));
        } catch (err) {
          fail(err);
        }
      },
    };
  }, [show, fail]);

  const value = useMemo<AppState>(() => {
    const tasks = allTasks.filter((task) => !task.deletedAt);
    return {
      ...actions,
      tasks,
      deletedTasks: allTasks.filter((task) => task.deletedAt),
      notes,
      owners: [...new Set(tasks.flatMap((task) => task.owners))].sort((a, b) => a.localeCompare(b)),
      today,
      authEnabled,
      toast,
      dismissToast: () => setToast(null),
      openTask: tasks.find((task) => task.id === openTaskId) ?? null,
      setOpenTaskId,
      captureOpen,
      setCaptureOpen,
    };
  }, [actions, allTasks, notes, today, authEnabled, toast, openTaskId, captureOpen]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
