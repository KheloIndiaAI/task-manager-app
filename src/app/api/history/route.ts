import { NextRequest, NextResponse } from "next/server";
import { todayISO } from "@/lib/dates";
import { buildHistory, searchHistory } from "@/lib/history";
import { listEngagements, listSnapshots } from "@/lib/storage";

/** The earlier days there are sheets for, or with ?q= the meetings on them that match. */
export async function GET(req: NextRequest) {
  const [snapshots, engagements] = await Promise.all([listSnapshots(), listEngagements()]);
  const history = buildHistory(snapshots, engagements, todayISO());
  const query = req.nextUrl.searchParams.get("q")?.trim().slice(0, 200);
  if (query) return NextResponse.json({ matches: searchHistory(history, query) });
  return NextResponse.json({ days: history.map(({ date, saved, entries }) => ({ date, saved, count: entries.length })) });
}
