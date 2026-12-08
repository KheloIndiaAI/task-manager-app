"use client";

import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";
import { registerServiceWorker } from "@/lib/install";
import { useApp } from "./app-provider";
import { InstallPrompt } from "./install-prompt";
import { TaskPanel } from "./task-panel";

export function Shell({ children }: { children: ReactNode }) {
  const { toast, dismissToast, openTask, setOpenTaskId } = useApp();

  useEffect(() => {
    registerServiceWorker();
  }, []);

  return (
    <>
      <main className="min-w-0 px-3 pb-12 max-sm:pb-28 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6 md:pt-8 lg:px-8">
        <div className="mx-auto max-w-[1400px]">{children}</div>
      </main>

      <div
        role="status"
        className="no-print pointer-events-none fixed inset-x-0 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-30 flex justify-center px-4 max-sm:bottom-[calc(4.75rem+env(safe-area-inset-bottom))]"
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

      <InstallPrompt />
      {openTask && <TaskPanel key={openTask.id} task={openTask} onClose={() => setOpenTaskId(null)} />}
    </>
  );
}
