"use client";

import { useSyncExternalStore } from "react";
import Image from "next/image";
import { Download, Share, SquarePlus, X } from "lucide-react";
import { installState, markInstalled, promptInstall, watchInstall } from "@/lib/install";
import { btn } from "./ui";

// Phones and tablets only: a desktop browser offers installing in its own address bar.
const TOUCH = "(hover: none) and (pointer: coarse)";
// "Not now" lasts until the tab is closed.
const LATER = "engage-install-later";

type Offer = "ready" | "ios" | "none";

let hiddenForNow = false;
// Told when "Not now" is pressed, since session storage has no event of its own in the same tab.
const dismissed = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  const touch = window.matchMedia(TOUCH);
  touch.addEventListener("change", listener);
  dismissed.add(listener);
  const stop = watchInstall(listener);
  return () => {
    touch.removeEventListener("change", listener);
    dismissed.delete(listener);
    stop();
  };
}

function later(): boolean {
  try {
    return sessionStorage.getItem(LATER) === "1";
  } catch {
    return false;
  }
}

function currentOffer(): Offer {
  if (hiddenForNow || !window.matchMedia(TOUCH).matches || later()) return "none";
  const state = installState();
  return state === "ready" || state === "ios" ? state : "none";
}

function notNow(): void {
  try {
    sessionStorage.setItem(LATER, "1");
  } catch {
    // Without storage it comes back when the page is reloaded.
  }
  hiddenForNow = true;
  dismissed.forEach((listener) => listener());
}

export function InstallPrompt() {
  const offer = useSyncExternalStore<Offer>(subscribe, currentOffer, () => "none");
  if (offer === "none") return null;

  return (
    <section
      aria-label="Install Engage"
      className="no-print animate-rise fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20 mx-auto max-w-md rounded-2xl border border-line bg-surface p-4 shadow-xl"
    >
      <div className="flex items-start gap-3">
        <Image src="/icons/icon-192.png" alt="" width={44} height={44} className="shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">Install Engage</h2>
          {offer === "ready" ? (
            <p className="mt-0.5 text-sm text-muted">Open the schedule from your home screen, like any other app.</p>
          ) : (
            <p className="mt-0.5 text-sm text-muted">
              Tap <Share className="inline h-4 w-4 align-[-3px]" aria-label="Share" /> in the browser&apos;s toolbar, then{" "}
              <span className="whitespace-nowrap font-medium text-ink">
                Add to Home Screen <SquarePlus className="inline h-4 w-4 align-[-3px]" aria-hidden />
              </span>
              .
            </p>
          )}
        </div>
        <button type="button" aria-label="Not now" className={`${btn.icon} -mr-2 -mt-2`} onClick={notNow}>
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" className={btn.ghost} onClick={notNow}>
          Not now
        </button>
        {offer === "ready" ? (
          <button type="button" className={btn.primary} onClick={() => void promptInstall()}>
            <Download className="h-4 w-4" aria-hidden /> Install
          </button>
        ) : (
          <button type="button" className={btn.primary} onClick={markInstalled}>
            I&apos;ve added it
          </button>
        )}
      </div>
    </section>
  );
}
