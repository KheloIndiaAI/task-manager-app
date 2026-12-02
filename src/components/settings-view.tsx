"use client";

import { useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Download, LogOut } from "lucide-react";
import { formatTimestamp } from "@/lib/format";
import { installState, promptInstall, watchInstall, type InstallState } from "@/lib/install";
import { readTheme, saveTheme, watchTheme, type Theme } from "@/lib/theme";
import { useApp } from "./app-provider";
import { NotificationSettings } from "./NotificationSettings";
import { btn, card } from "./ui";

const THEMES: { key: Theme; label: string }[] = [
  { key: "system", label: "Match device" },
  { key: "light", label: "Light" },
  { key: "dark", label: "Dark" },
];

const SHORTCUTS = [
  ["N", "Add a task"],
  ["R", "New note"],
  ["/", "Search, on Tasks"],
];

const INSTALL_TEXT: Record<InstallState, string> = {
  installed: "This app is installed on this device.",
  ready: "Open it from your home screen or desktop, in its own window.",
  ios: "In Safari, tap Share, then Add to Home Screen. Reminders on iPhone and iPad only work from there.",
  manual: "Open your browser's menu and choose Install app or Add to Home screen, if it's offered.",
};

function InstallSettings() {
  const state = useSyncExternalStore<InstallState>(watchInstall, installState, () => "manual");
  return (
    <section className={card}>
      <h2 className="font-semibold">Install the app</h2>
      <p className="mt-1 text-sm text-muted">{INSTALL_TEXT[state]}</p>
      {state === "ready" && (
        <button type="button" className={`${btn.primary} mt-3`} onClick={() => void promptInstall()}>
          <Download className="h-4 w-4" aria-hidden /> Install
        </button>
      )}
    </section>
  );
}

export function SettingsView() {
  const { deletedTasks, restoreTask, purgeTask, authEnabled } = useApp();
  const theme = useSyncExternalStore<Theme>(watchTheme, readTheme, () => "system");
  const router = useRouter();

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="mb-5 text-2xl font-semibold tracking-tight">Settings</h1>

      <section className={card}>
        <h2 className="font-semibold">Appearance</h2>
        <div className="mt-3 grid grid-cols-3 gap-1 rounded-xl bg-raised p-1">
          {THEMES.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              aria-pressed={theme === key}
              onClick={() => saveTheme(key)}
              className="min-h-11 rounded-lg text-sm font-medium text-muted aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-sm"
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      <InstallSettings />

      <NotificationSettings />

      <section className={card}>
        <h2 className="font-semibold">Recently deleted</h2>
        <p className="mt-1 text-sm text-muted">Tasks stay here for 30 days.</p>
        <ul className="mt-2">
          {deletedTasks.map((task) => (
            <li key={task.id} className="flex flex-wrap items-center gap-2 border-t border-line py-2 first:border-t-0">
              <span className="min-w-0 flex-1 basis-40 break-words">
                {task.title}
                <span className="block text-xs text-muted">Deleted {formatTimestamp(task.deletedAt!)}</span>
              </span>
              <button type="button" className={btn.secondary} onClick={() => void restoreTask(task.id)}>
                Restore
              </button>
              <button
                type="button"
                className={btn.danger}
                onClick={() => window.confirm(`Delete “${task.title}” for good?`) && void purgeTask(task.id)}
              >
                Delete for good
              </button>
            </li>
          ))}
        </ul>
        {deletedTasks.length === 0 && <p className="text-sm">Nothing has been deleted.</p>}
      </section>

      <section className={`${card} hidden md:block`}>
        <h2 className="font-semibold">Keyboard shortcuts</h2>
        <dl className="mt-2 grid grid-cols-[48px_minmax(0,1fr)] gap-y-2 text-sm">
          {SHORTCUTS.map(([key, label]) => (
            <div key={key} className="contents">
              <dt>
                <kbd className="rounded border border-line-strong px-2 py-0.5 font-semibold">{key}</kbd>
              </dt>
              <dd>{label}</dd>
            </div>
          ))}
        </dl>
      </section>

      {authEnabled && (
        <button
          type="button"
          className={btn.secondary}
          onClick={async () => {
            await fetch("/api/logout", { method: "POST" });
            router.replace("/login");
            router.refresh();
          }}
        >
          <LogOut className="h-4 w-4" aria-hidden /> Log out
        </button>
      )}
    </div>
  );
}
