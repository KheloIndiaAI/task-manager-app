"use client";

import { AlertCircle, X } from "lucide-react";

export function Toast({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center px-4 pt-4 safe-top">
      <div
        role="alert"
        className="animate-toast-in pointer-events-auto flex max-w-md items-start gap-2 rounded-xl border border-red-200 bg-white px-4 py-3 text-sm text-red-700 shadow-lg shadow-red-900/5 dark:border-red-900 dark:bg-slate-900 dark:text-red-300"
      >
        <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden />
        <span className="flex-1">{message}</span>
        <button
          onClick={onDismiss}
          aria-label="Dismiss"
          className="-m-1 flex-shrink-0 rounded-full p-1 text-red-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
