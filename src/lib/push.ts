import * as webpush from "web-push";
import { deletePushSubscriptionById, listPushSubscriptions } from "./storage";

let configured = false;

function ensureConfigured() {
  if (configured) return;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) {
    throw new Error("NEXT_PUBLIC_VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY are not set");
  }
  webpush.setVapidDetails("mailto:no-reply@example.com", publicKey, privateKey);
  configured = true;
}

export function pushConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

/**
 * Sends a notification payload to every stored subscription, dropping any
 * that the push service reports as gone (expired or the user revoked
 * permission) — a 404/410 from web-push means that endpoint is dead.
 */
export async function broadcastNotification(payload: {
  title: string;
  body: string;
}): Promise<{ sent: number; removed: number }> {
  ensureConfigured();
  const subs = await listPushSubscriptions();
  let sent = 0;
  let removed = 0;

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: sub.keys },
          JSON.stringify(payload)
        );
        sent += 1;
      } catch (err) {
        const statusCode = (err as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await deletePushSubscriptionById(sub.id);
          removed += 1;
        } else {
          console.error("[push] failed to send to a subscription:", err);
        }
      }
    })
  );

  return { sent, removed };
}
