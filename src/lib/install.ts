/** Chrome and Edge only. Not in TypeScript's DOM types. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<unknown>;
}

export type InstallState = "installed" | "ready" | "ios" | "manual";

let promptEvent: InstallPromptEvent | null = null;
let installedNow = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

// The browser may offer installing before Settings is opened, so the offer is kept here.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    promptEvent = event as InstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    promptEvent = null;
    installedNow = true;
    notify();
  });
}

export function isIOS(): boolean {
  // iPads report themselves as Macs, but Macs have no touch screen.
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

export function installState(): InstallState {
  if (installedNow || window.matchMedia("(display-mode: standalone)").matches) return "installed";
  if (promptEvent) return "ready";
  return isIOS() ? "ios" : "manual";
}

export function watchInstall(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function promptInstall(): Promise<void> {
  const event = promptEvent;
  promptEvent = null; // Each offer can be used once.
  await event?.prompt();
  notify();
}

export function registerServiceWorker(): void {
  navigator.serviceWorker?.register("/sw.js", { updateViaCache: "none" }).catch((err) => {
    console.warn("Offline page and reminders are unavailable:", err);
  });
}
