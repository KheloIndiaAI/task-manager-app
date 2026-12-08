"use client";

import { useSyncExternalStore } from "react";

export type Tab = "view" | "edit" | "history";

const KEY = "engage-tab";
const listeners = new Set<() => void>();
let current: Tab | null = null;

function read(): Tab {
  if (current === null) {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {
      // Storage can be turned off; the app then always opens on View.
    }
    current = saved === "edit" || saved === "history" ? saved : "view";
  }
  return current;
}

export function setTab(tab: Tab) {
  current = tab;
  try {
    localStorage.setItem(KEY, tab);
  } catch {}
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** The tab last used on this device. */
export const useTab = (): Tab => useSyncExternalStore(subscribe, read, () => "view");
