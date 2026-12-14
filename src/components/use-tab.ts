"use client";

import { useSyncExternalStore } from "react";

/**
 * A choice between a few things that is remembered on this device. Until one is picked, `start` says which to
 * show (the first, if it is not given).
 */
function remembered<T extends string>(key: string, options: readonly [T, ...T[]], start: () => T = () => options[0]) {
  const listeners = new Set<() => void>();
  let current: T | null = null;
  const read = (): T => {
    if (current === null) {
      let saved: string | null = null;
      try {
        saved = localStorage.getItem(key);
      } catch {
        // Storage can be turned off; the app then always opens on the starting choice.
      }
      current = options.find((option) => option === saved) ?? start();
    }
    return current;
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  return {
    use: (): T => useSyncExternalStore(subscribe, read, () => options[0]),
    set: (value: T) => {
      current = value;
      try {
        localStorage.setItem(key, value);
      } catch {}
      listeners.forEach((listener) => listener());
    },
  };
}

export type Tab = "view" | "edit" | "history" | "contacts";
export const { use: useTab, set: setTab } = remembered<Tab>("engage-tab", ["view", "edit", "history", "contacts"]);

/** How the meetings are shown: phones start on the list, wider screens on the sheet. */
export type Layout = "list" | "sheet";
export const { use: useLayout, set: setLayout } = remembered<Layout>("engage-phone-layout", ["list", "sheet"], () =>
  window.matchMedia("(min-width: 640px)").matches ? "sheet" : "list"
);
