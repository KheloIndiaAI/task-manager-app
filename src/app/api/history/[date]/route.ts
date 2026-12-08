import { NextRequest, NextResponse } from "next/server";
import { todayISO } from "@/lib/dates";
import { buildHistory } from "@/lib/history";
import { listEngagements, listSnapshots } from "@/lib/storage";

type Context = { params: Promise<{ date: string }> };

/** One earlier day's sheet. */
export async function GET(_req: NextRequest, { params }: Context) {
  const { date } = await params;
  const [snapshots, engagements] = await Promise.all([listSnapshots(), listEngagements()]);
  const day = buildHistory(snapshots, engagements, todayISO()).find((item) => item.date === date);
  return day ? NextResponse.json({ day }) : NextResponse.json({ error: "there is no sheet for that day" }, { status: 404 });
}
