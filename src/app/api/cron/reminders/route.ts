import { NextRequest, NextResponse } from "next/server";
import { todayISO } from "@/lib/dates";
import { broadcastNotification, pushConfigured } from "@/lib/push";
import { listAllTasks, purgeTask, recordSheet } from "@/lib/storage";
import { compareTasks } from "@/lib/task-logic";

export const maxDuration = 30;

const KEEP_DELETED_MS = 30 * 86_400_000;

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // And one on which it isn't opened at all.
  await recordSheet();

  const all = await listAllTasks();
  const expired = all.filter((t) => t.deletedAt && Date.now() - Date.parse(t.deletedAt) > KEEP_DELETED_MS);
  await Promise.all(expired.map((task) => purgeTask(task.id)));

  if (!pushConfigured()) return NextResponse.json({ skipped: "push not configured" });

  const today = todayISO();
  const due = all
    .filter((t) => !t.deletedAt && t.status !== "done" && t.dueDate && t.dueDate <= today)
    .sort(compareTasks(today));
  if (due.length === 0) return NextResponse.json({ notified: 0 });

  const overdue = due.filter((t) => t.dueDate! < today).length;
  const parts = [
    overdue > 0 && `${overdue} overdue`,
    due.length > overdue && `${due.length - overdue} due today`,
  ].filter(Boolean);
  const more = due.length > 5 ? `, and ${due.length - 5} more` : "";

  const result = await broadcastNotification({
    title: parts.join(", "),
    body: due.slice(0, 5).map((t) => t.title).join(", ") + more,
  });
  return NextResponse.json({ notified: result.sent, removedStaleSubscriptions: result.removed });
}
