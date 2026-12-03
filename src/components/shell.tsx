"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarClock, CheckCheck, ImageUpscale, Mic, NotebookText, Settings, X } from "lucide-react";
import { registerServiceWorker } from "@/lib/install";
import { useApp } from "./app-provider";
import { CaptureSheet } from "./capture-sheet";
import { TaskPanel } from "./task-panel";
import { btn } from "./ui";

const LINKS = [
  { href: "/engagement", label: "Engagement", icon: CalendarClock },
  { href: "/notes", label: "Notes", icon: NotebookText },
  { href: "/enhance", label: "Enhance", icon: ImageUpscale },
  { href: "/settings", label: "Settings", icon: Settings },
];

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { notes, toast, dismissToast, openTask, setOpenTaskId, captureOpen, setCaptureOpen } = useApp();
  const toReview = notes.reduce((sum, note) => sum + note.suggestions.length, 0);
  // The Engagement page's own "Add" button already opens this same capture sheet,
  // so the global record entry points would just be a redundant second way in.
  const hideGlobalCapture = pathname === "/engagement";

  useEffect(() => {
    registerServiceWorker();
    // The "New note" shortcut on the installed app's icon opens /engagement?capture=1.
    if (new URLSearchParams(window.location.search).has("capture")) {
      window.history.replaceState(null, "", window.location.pathname);
      setCaptureOpen(true);
    }
  }, [setCaptureOpen]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
      if (document.querySelector("dialog[open]")) return;
      const key = event.key.toLowerCase();
      const target = key === "n" ? "quick-add" : key === "/" ? "task-search" : null;
      const input = target && document.getElementById(target);
      if (input) {
        event.preventDefault();
        input.focus();
      } else if (key === "r" && !hideGlobalCapture) {
        event.preventDefault();
        setCaptureOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setCaptureOpen, hideGlobalCapture]);

  const badge = (label: string) =>
    label === "Notes" && toReview > 0 ? (
      <span className="rounded-full bg-accent px-1.5 text-xs font-semibold text-on-accent">
        {toReview}
        <span className="sr-only"> to review</span>
      </span>
    ) : null;

  return (
    <div className="md:flex">
      <aside className="no-print sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line bg-surface p-4 md:flex">
        <div className="mb-5 flex items-center gap-2.5 px-2 text-base font-semibold">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-on-accent">
            <CheckCheck className="h-5 w-5" aria-hidden />
          </span>
          Engage
        </div>
        {!hideGlobalCapture && (
          <button type="button" className={`${btn.primary} mb-5 min-h-11`} onClick={() => setCaptureOpen(true)}>
            <Mic className="h-4 w-4" aria-hidden /> New note
          </button>
        )}
        <nav aria-label="Main" className="space-y-1">
          {LINKS.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={pathname === href ? "page" : undefined}
              className="flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium text-muted transition-colors hover:bg-raised hover:text-ink aria-[current=page]:bg-accent-soft aria-[current=page]:text-accent-ink"
            >
              <Icon className="h-4.5 w-4.5" aria-hidden />
              <span className="flex-1">{label}</span>
              {badge(label)}
            </Link>
          ))}
        </nav>
        <p className="mt-auto px-3 text-xs leading-5 text-muted">
          Press <kbd className="font-semibold">N</kbd> to add, <kbd className="font-semibold">R</kbd> to record.
        </p>
      </aside>

      <main className="min-w-0 flex-1 px-4 pb-32 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6 md:px-8 md:pb-12 md:pt-8">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>

      {!hideGlobalCapture && (
        <button
          type="button"
          onClick={() => setCaptureOpen(true)}
          aria-label="New note"
          className="no-print fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-20 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-on-accent shadow-lg md:hidden"
        >
          <Mic className="h-6 w-6" aria-hidden />
        </button>
      )}

      <nav
        aria-label="Main"
        className="no-print fixed inset-x-0 bottom-0 z-10 grid grid-cols-4 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {LINKS.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={pathname === href ? "page" : undefined}
            className="relative flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium text-muted aria-[current=page]:text-accent-ink"
          >
            <Icon className="h-5 w-5" aria-hidden />
            {label}
            <span className="absolute left-1/2 top-1.5 ml-2">{badge(label)}</span>
          </Link>
        ))}
      </nav>

      <div
        role="status"
        className="no-print pointer-events-none fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 flex justify-center pl-4 pr-20 md:bottom-6 md:px-4"
      >
        {toast && (
          <div
            key={toast.id}
            className={`animate-rise pointer-events-auto flex max-w-md items-center gap-2 rounded-xl py-1.5 pl-4 pr-1.5 text-sm shadow-lg ${
              toast.tone === "error" ? "bg-danger-soft text-danger" : "bg-ink text-page"
            }`}
          >
            <span className="min-w-0 break-words py-1.5">{toast.message}</span>
            {toast.undo && (
              <button
                type="button"
                className="min-h-9 rounded-lg px-3 font-semibold underline underline-offset-4"
                onClick={() => {
                  toast.undo?.();
                  dismissToast();
                }}
              >
                Undo
              </button>
            )}
            <button type="button" aria-label="Dismiss" className="p-2" onClick={dismissToast}>
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
        )}
      </div>

      {openTask && <TaskPanel key={openTask.id} task={openTask} onClose={() => setOpenTaskId(null)} />}
      {captureOpen && <CaptureSheet onClose={() => setCaptureOpen(false)} />}
    </div>
  );
}
