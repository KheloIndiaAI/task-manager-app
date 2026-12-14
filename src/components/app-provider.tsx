"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Contact } from "@/lib/contacts";
import { clockAt, todayISO } from "@/lib/dates";
import { applyToEngagements, invertChange, isOver, mergeSheet } from "@/lib/engagement-logic";
import type { QuickAddResult } from "@/lib/quick-add";
import { isEmptyChange } from "@/lib/sheet-edit";
import type { Engagement, NewEngagement, NewTask, SheetChange, SheetFormat, Task } from "@/lib/types";

interface ToastState {
  id: number;
  message: string;
  tone: "info" | "error";
  undo?: () => void;
}

/** "failed" means the change is still here and will be sent again, not that it is lost. */
export type SaveState = "saved" | "saving" | "failed";

interface SheetStep {
  undo: SheetChange;
  redo: SheetChange;
}

interface AppState {
  tasks: Task[];
  deletedTasks: Task[];
  engagements: Engagement[];
  owners: string[];
  today: string;
  authEnabled: boolean;
  toast: ToastState | null;
  dismissToast: () => void;
  openTask: Task | null;
  setOpenTaskId: (id: string | null) => void;
  addTask: (input: QuickAddResult) => Promise<boolean>;
  patchTask: (id: string, patch: Partial<NewTask>, done?: string) => Promise<void>;
  deleteTask: (task: Task) => Promise<void>;
  restoreTask: (id: string) => Promise<void>;
  purgeTask: (id: string) => Promise<void>;
  /** Adds what the AI finds in the text to the sheet. Throws with a message to show when it can't. */
  /** Also says how many were left out because they were on the sheet already. */
  addFromText: (text: string) => Promise<{ added: Engagement[]; skipped: number; contacts: Contact[] }>;
  addEngagement: (input: Partial<NewEngagement> & { subject: string }) => Promise<Engagement | null>;
  deleteEngagement: (engagement: Engagement) => void;
  /** As one change, so that one Undo brings them all back. */
  deleteEngagements: (engagements: Engagement[]) => void;
  /** Ticks meetings off as complete, which takes them off the sheet, or puts them back. One Undo reverses it. */
  completeEngagements: (engagements: Engagement[], done: boolean) => void;
  /** Cancelled meetings stay on the sheet, struck through. */
  cancelEngagements: (engagements: Engagement[], cancelled: boolean) => void;
  sheetFormat: SheetFormat;
  saveState: SaveState;
  canUndoSheet: boolean;
  canRedoSheet: boolean;
  /** Shows a change to the sheet at once, sends it in order, and makes it undoable. */
  saveSheet: (change: SheetChange) => void;
  undoSheet: () => void;
  redoSheet: () => void;
  /** Resolves once every change to the sheet has been sent: false when some could not be. */
  flushSheet: () => Promise<boolean>;
  notify: (message: string, isError?: boolean) => void;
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

/** The server refused the change itself, so sending it again would not help. */
class RejectedError extends Error {}

async function send<T>(path: string, method: string, body?: unknown): Promise<T> {
  let res: Response;
  const json = body === undefined ? undefined : JSON.stringify(body);
  try {
    res = await fetch(path, {
      method,
      headers: json === undefined ? undefined : { "Content-Type": "application/json" },
      body: json,
      // Lets an edit finish saving when the app is closed right after it. Browsers allow 64 KB.
      keepalive: json !== undefined && json.length < 15_000,
    });
  } catch {
    throw new Error("You seem to be offline. Check your connection and try again.");
  }
  const data = await res.json().catch(() => null);
  if (res.status === 401) throw new Error("You've been logged out. Reload the page to log in.");
  if ([400, 404, 413].includes(res.status)) throw new RejectedError(data?.error ?? "That change couldn't be saved.");
  if (!res.ok) throw new Error(data?.error ?? "Something went wrong. Try again.");
  return data as T;
}

const messageOf = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong. Try again.");
const byId = <T extends { id: string }>(list: T[], item: T) => list.map((x) => (x.id === item.id ? item : x));

export function AppProvider({
  initialTasks,
  initialEngagements,
  initialSheetFormat,
  initialToday,
  authEnabled,
  children,
}: {
  initialTasks: Task[];
  initialEngagements: Engagement[];
  initialSheetFormat: SheetFormat;
  initialToday: string;
  authEnabled: boolean;
  children: ReactNode;
}) {
  const [allTasks, setAllTasks] = useState(initialTasks);
  const [allEngagements, setAllEngagements] = useState(initialEngagements);
  const [sheetFormat, setSheetFormat] = useState(initialSheetFormat);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [sheetSteps, setSheetSteps] = useState<{ past: SheetStep[]; future: SheetStep[] }>({ past: [], future: [] });
  const [today, setToday] = useState(initialToday);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const toastCount = useRef(0);
  const latestTasks = useRef(allTasks);
  const latestEngagements = useRef(allEngagements);
  const latestFormat = useRef(sheetFormat);
  const unsent = useRef<SheetChange[]>([]);
  const sending = useRef<Promise<boolean> | null>(null);

  useEffect(() => {
    latestTasks.current = allTasks;
  }, [allTasks]);

  useEffect(() => {
    latestEngagements.current = allEngagements;
  }, [allEngagements]);

  useEffect(() => {
    latestFormat.current = sheetFormat;
  }, [sheetFormat]);

  const show = useCallback((message: string, undo?: () => void, tone: ToastState["tone"] = "info") => {
    setToast({ id: ++toastCount.current, message, tone, undo });
  }, []);
  const fail = useCallback((err: unknown) => show(messageOf(err), undefined, "error"), [show]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.undo || toast.tone === "error" ? 10_000 : 4_000);
    return () => clearTimeout(timer);
  }, [toast]);

  const flushSheet = useCallback((): Promise<boolean> => {
    const run = async () => {
      let rejected = false;
      do {
        while (unsent.current.length > 0) {
          setSaveState("saving");
          try {
            await api("/api/engagements", "PATCH", unsent.current[0]);
          } catch (err) {
            fail(err);
            if (!(err instanceof RejectedError)) {
              setSaveState("failed");
              return false;
            }
            rejected = true;
          }
          unsent.current.shift();
        }
        setSaveState("saved");
        if (!rejected) return true;
        // What is on screen includes the refused change, so show what is really saved.
        const saved = await send<{ engagements: Engagement[]; sheet: SheetFormat }>("/api/engagements?deleted=1", "GET");
        if (unsent.current.length === 0) {
          setAllEngagements(saved.engagements);
          setSheetFormat(saved.sheet);
        }
      } while (unsent.current.length > 0);
      return false;
    };
    sending.current ??= run()
      .catch(() => false)
      .finally(() => {
        sending.current = null;
      });
    return sending.current;
  }, [fail]);

  useEffect(() => {
    const onOnline = () => void flushSheet();
    const onLeave = (event: BeforeUnloadEvent) => {
      if (unsent.current.length > 0) event.preventDefault();
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("beforeunload", onLeave);
    };
  }, [flushSheet]);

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
        const [{ tasks }, { engagements, sheet }] = await Promise.all([
          send<{ tasks: Task[] }>("/api/tasks?deleted=1", "GET"),
          send<{ engagements: Engagement[]; sheet: SheetFormat }>("/api/engagements?deleted=1", "GET"),
        ]);
        if (changesRunning > 0 || changesStarted !== before || unsent.current.length > 0) return;
        setAllTasks(tasks);
        setAllEngagements(engagements);
        setSheetFormat(sheet);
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

    /** Shows and sends a change, and returns the one that would put everything back. */
    const changeSheet = (change: SheetChange): SheetChange => {
      const undo = invertChange(change, latestEngagements.current, latestFormat.current);
      // Set here as well as after the render, for a second change made before then.
      latestEngagements.current = applyToEngagements(latestEngagements.current, change);
      latestFormat.current = mergeSheet(latestFormat.current, change.sheet);
      setAllEngagements(latestEngagements.current);
      setSheetFormat(latestFormat.current);
      unsent.current.push(change);
      void flushSheet();
      return undo;
    };
    const remember = (step: SheetStep) =>
      setSheetSteps(({ past }) => ({ past: [...past.slice(-99), step], future: [] }));
    const saveSheet = (change: SheetChange) => {
      if (!isEmptyChange(change)) remember({ undo: changeSheet(change), redo: change });
    };

    const deleteEngagements = (list: Engagement[]) => {
      const set = (deletedAt: string | null) => ({ entries: list.map(({ id }) => ({ id, patch: { deletedAt } })) });
      saveSheet(set(new Date().toISOString()));
      show(list.length === 1 ? `Deleted “${list[0].subject}”` : `Deleted ${list.length} rows`, () => saveSheet(set(null)));
    };

    const completeEngagements = (list: Engagement[], done: boolean) => {
      const set = (doneAt: string | null) => ({ entries: list.map(({ id }) => ({ id, patch: { doneAt } })) });
      saveSheet(set(done ? new Date().toISOString() : null));
      if (done) {
        show(list.length === 1 ? `Completed “${list[0].subject}”` : `Completed ${list.length} rows`, () => saveSheet(set(null)));
      } else {
        const stays = list.filter((entry) => isOver({ ...entry, doneAt: null }, clockAt()));
        show(stays.length > 0 ? "No longer ticked off, but its time is over, so it stays off the sheet." : "Back on the sheet.");
      }
    };

    const cancelEngagements = (list: Engagement[], cancelled: boolean) => {
      const set = (cancelledAt: string | null) => ({ entries: list.map(({ id }) => ({ id, patch: { cancelledAt } })) });
      saveSheet(set(cancelled ? new Date().toISOString() : null));
      const what = list.length === 1 ? `“${list[0].subject}”` : `${list.length} meetings`;
      show(cancelled ? `Cancelled ${what}. It stays on the sheet, struck through.` : `${what} is on again.`, () =>
        saveSheet(set(cancelled ? null : new Date().toISOString()))
      );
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
      addFromText: async (text: string) => {
        const { engagements, skipped, contacts } = await api<{ engagements: Engagement[]; skipped: number; contacts: Contact[] }>(
          "/api/engagements/extract",
          "POST",
          { text }
        );
        const saved = contacts.length > 0 ? `${contacts.length === 1 ? contacts[0].name : `${contacts.length} people`} saved to Contacts` : "";
        if (engagements.length > 0) {
          latestEngagements.current = [...latestEngagements.current, ...engagements];
          setAllEngagements(latestEngagements.current);
          const set = (deletedAt: string | null) => ({
            entries: engagements.map(({ id }) => ({ id, patch: { deletedAt } })),
          });
          remember({ undo: set(new Date().toISOString()), redo: set(null) });
          const count = engagements.length;
          const already = skipped > 0 ? `. ${skipped} already on it ${skipped === 1 ? "was" : "were"} left out` : "";
          show(`Added ${count} ${count === 1 ? "entry" : "entries"} to the sheet${already}${saved && `. ${saved}`}`, () =>
            saveSheet(set(new Date().toISOString()))
          );
        } else if (saved) show(saved);
        return { added: engagements, skipped, contacts };
      },
      addEngagement: async (input: Partial<NewEngagement> & { subject: string }) => {
        try {
          const { engagement } = await api<{ engagement: Engagement }>("/api/engagements", "POST", input);
          latestEngagements.current = [...latestEngagements.current, engagement];
          setAllEngagements(latestEngagements.current);
          const set = (deletedAt: string | null) => ({ entries: [{ id: engagement.id, patch: { deletedAt } }] });
          remember({ undo: set(new Date().toISOString()), redo: set(null) });
          return engagement;
        } catch (err) {
          fail(err);
          return null;
        }
      },
      deleteEngagement: (engagement: Engagement) => deleteEngagements([engagement]),
      deleteEngagements,
      completeEngagements,
      cancelEngagements,
      saveSheet,
      undoStep: (step: SheetStep) => {
        changeSheet(step.undo);
        setSheetSteps(({ past, future }) => ({ past: past.slice(0, -1), future: [step, ...future] }));
      },
      redoStep: (step: SheetStep) => {
        changeSheet(step.redo);
        setSheetSteps(({ past, future }) => ({ past: [...past, step], future: future.slice(1) }));
      },
      notify: (message: string, isError = false) => show(message, undefined, isError ? "error" : "info"),
    };
  }, [show, fail, flushSheet]);

  const value = useMemo<AppState>(() => {
    const tasks = allTasks.filter((task) => !task.deletedAt);
    const { undoStep, redoStep, ...shared } = actions;
    const lastStep = sheetSteps.past.at(-1);
    const [nextStep] = sheetSteps.future;
    return {
      ...shared,
      sheetFormat,
      saveState,
      flushSheet,
      canUndoSheet: Boolean(lastStep),
      canRedoSheet: Boolean(nextStep),
      undoSheet: () => lastStep && undoStep(lastStep),
      redoSheet: () => nextStep && redoStep(nextStep),
      tasks,
      deletedTasks: allTasks.filter((task) => task.deletedAt),
      engagements: allEngagements.filter((engagement) => !engagement.deletedAt),
      owners: [...new Set(tasks.flatMap((task) => task.owners))].sort((a, b) => a.localeCompare(b)),
      today,
      authEnabled,
      toast,
      dismissToast: () => setToast(null),
      openTask: tasks.find((task) => task.id === openTaskId) ?? null,
      setOpenTaskId,
    };
  }, [
    actions,
    allTasks,
    allEngagements,
    sheetFormat,
    saveState,
    sheetSteps,
    flushSheet,
    today,
    authEnabled,
    toast,
    openTaskId,
  ]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
