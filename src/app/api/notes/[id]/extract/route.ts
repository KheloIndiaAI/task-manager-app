import { NextRequest, NextResponse } from "next/server";
import { findTasksInNote } from "@/lib/note-actions";
import { getNote } from "@/lib/storage";

export const maxDuration = 60;

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const note = await getNote((await params).id);
  if (!note) return NextResponse.json({ error: "note not found" }, { status: 404 });
  const { note: updated, engagements } = await findTasksInNote(note);
  return NextResponse.json({ note: updated, engagements });
}
