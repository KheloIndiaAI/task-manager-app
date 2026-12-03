import { NextRequest, NextResponse } from "next/server";
import { findTasksInNote } from "@/lib/note-actions";
import { createNote, listNotes } from "@/lib/storage";
import { createNoteSchema, formatZodError } from "@/lib/validation";

export const maxDuration = 60;

export async function GET() {
  return NextResponse.json({ notes: await listNotes() });
}

export async function POST(req: NextRequest) {
  const parsed = createNoteSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }
  const { transcript, source, findTasks } = parsed.data;

  const note = await createNote({
    transcript,
    source,
    summary: "",
    status: findTasks ? "failed" : "plain",
    error: findTasks ? "Finding tasks was interrupted. Try again." : null,
    suggestions: [],
    taskIds: [],
    engagementIds: [],
  });
  const result = findTasks ? await findTasksInNote(note) : { note, engagements: [] };
  return NextResponse.json({ note: result.note, engagements: result.engagements }, { status: 201 });
}
