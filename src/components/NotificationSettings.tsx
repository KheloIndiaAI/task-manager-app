"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, BellRing } from "lucide-react";

type Status = "unsupported" | "checking" | "off" | "on" | "denied";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const output = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) output[i] = rawData.charCodeAt(i);
  return output;
}

export function NotificationSettings() {
  const [status, setStatus] = useState<Status>("checking");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    async function check() {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        setStatus("unsupported");
        return;
      }
      if (Notification.permission === "denied") {
        setStatus("denied");
        return;
      }
      const registration = await navigator.serviceWorker.getRegistration();
      const existing = await registration?.pushManager.getSubscription();
      setStatus(existing ? "on" : "off");
    }
    check();
  }, []);

  async function enable() {
    setBusy(true);
    setError(null);
    try {
      const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!publicKey) throw new Error("Push notifications aren't configured on this deployment.");

      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "denied" : "off");
        return;
      }

      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });

      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(subscription.toJSON()),
      });
      if (!res.ok) throw new Error("Failed to save subscription");
      setStatus("on");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to enable notifications");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setError(null);
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await fetch("/api/push/unsubscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
      }
      setStatus("off");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to disable notifications");
    } finally {
      setBusy(false);
    }
  }

  if (status === "unsupported" || status === "checking") return null;

  return (
    <div className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <h2 className="mb-2 flex items-center gap-1.5 text-base font-semibold text-ink">
        {status === "on" ? (
          <BellRing className="h-4 w-4 text-muted" />
        ) : status === "denied" ? (
          <BellOff className="h-4 w-4 text-muted" />
        ) : (
          <Bell className="h-4 w-4 text-muted" />
        )}
        Reminders
      </h2>
      {status === "denied" ? (
        <p className="text-sm text-muted">
          Notifications are blocked for this site in your browser settings.
        </p>
      ) : status === "on" ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted">
            Push notifications are on — you&apos;ll get one message around 8:30 each morning.
          </p>
          <button
            onClick={disable}
            disabled={busy}
            className="flex-shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium min-h-10 text-muted hover:bg-raised disabled:opacity-60"
          >
            Turn off
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted">
            Get one message around 8:30 each morning if anything is due or overdue.
          </p>
          <button
            onClick={enable}
            disabled={busy}
            className="flex-shrink-0 rounded-lg bg-accent min-h-10 px-3.5 text-sm font-medium text-on-accent disabled:opacity-60"
          >
            Enable
          </button>
        </div>
      )}
      {error && <p className="mt-1 text-sm text-danger">{error}</p>}
    </div>
  );
}
