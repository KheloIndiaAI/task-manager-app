/** Chrome and Edge only. Not in TypeScript's DOM types. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<unknown>;
}

export type InstallState = "installed" | "ready" | "ios" | "manual";

// Set once the app has been installed on this device, so the offer to install is not made again.
const INSTALLED = "engage-installed";

let promptEvent: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

function remember(installed: boolean): void {
  try {
    if (installed) localStorage.setItem(INSTALLED, "1");
    else localStorage.removeItem(INSTALLED);
  } catch {
    // Private browsing can refuse storage; the offer then simply comes back next time.
  }
}

function remembered(): boolean {
  try {
    return localStorage.getItem(INSTALLED) === "1";
  } catch {
    return false;
  }
}

// The browser may offer installing as soon as the page loads, before anything asks, so the offer is kept here.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    promptEvent = event as InstallPromptEvent;
    // Chrome only offers this when the app is not installed, so it was removed since.
    remember(false);
    notify();
  });
  window.addEventListener("appinstalled", () => {
    promptEvent = null;
    remember(true);
    notify();
  });
}

export function isIOS(): boolean {
  // iPads report themselves as Macs, but Macs have no touch screen.
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

/** True when running as the installed app rather than in a browser tab. */
function isStandalone(): boolean {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || window.matchMedia("(display-mode: standalone)").matches;
}

export function installState(): InstallState {
  if (isStandalone() || remembered()) return "installed";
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

/**
 * Safari never says whether the app was added to the Home Screen, so the person says so,
 * and the instructions are not shown on this device again.
 */
export function markInstalled(): void {
  remember(true);
  notify();
}

export function registerServiceWorker(): void {
  navigator.serviceWorker?.register("/sw.js", { updateViaCache: "none" }).catch((err) => {
    console.warn("Offline page and reminders are unavailable:", err);
  });
}
