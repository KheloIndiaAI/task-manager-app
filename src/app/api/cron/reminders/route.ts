import { NextRequest, NextResponse } from "next/server";
import { listTasks } from "@/lib/storage";
import { formatDueDate } from "@/lib/format";
import { broadcastNotification, pushConfigured } from "@/lib/push";

export const maxDuration = 30;

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  if (!cronSecret || auth !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!pushConfigured()) {
    return NextResponse.json({ skipped: "push not configured" });
  }

  const tasks = await listTasks();
  const dueOrOverdue = tasks.filter((t) => {
    if (t.status === "done" || !t.dueDate) return false;
    const tone = formatDueDate(t.dueDate).tone;
    return tone === "today" || tone === "overdue";
  });

  if (dueOrOverdue.length === 0) {
    return NextResponse.json({ notified: 0 });
  }

  const overdueCount = dueOrOverdue.filter((t) => formatDueDate(t.dueDate).tone === "overdue").length;
  const todayCount = dueOrOverdue.length - overdueCount;
  const titleParts = [];
  if (overdueCount > 0) titleParts.push(`${overdueCount} overdue`);
  if (todayCount > 0) titleParts.push(`${todayCount} due today`);

  const body = dueOrOverdue
    .slice(0, 5)
    .map((t) => t.title)
    .join(", ") + (dueOrOverdue.length > 5 ? `, +${dueOrOverdue.length - 5} more` : "");

  const result = await broadcastNotification({
    title: `Task Manager: ${titleParts.join(", ")}`,
    body,
  });

  return NextResponse.json({ notified: result.sent, removedStaleSubscriptions: result.removed });
}
