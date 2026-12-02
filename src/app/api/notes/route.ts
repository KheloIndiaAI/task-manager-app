import { NextRequest, NextResponse } from "next/server";
import { createNote, createTasks, listNotes } from "@/lib/storage";
import { extractSummaryAndTasks } from "@/lib/groq";
import { createNoteSchema, formatZodError } from "@/lib/validation";

export async function GET() {
  const notes = await listNotes();
  return NextResponse.json({ notes });
}

export async function POST(req: NextRequest) {
  const json = await req.json().catch(() => null);
  const parsed = createNoteSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }
  const { transcript, source = "typed", audioUrl = null } = parsed.data;

  try {
    const extraction = await extractSummaryAndTasks(transcript);
    const noteId = crypto.randomUUID();

    const createdTasks = await createTasks(
      extraction.tasks.map((t) => ({
        title: t.title,
        description: t.description,
        status: "todo" as const,
        priority: t.priority,
        urgency: t.urgency,
        dueDate: t.dueDate,
        noteId,
      }))
    );

    const note = await createNote({
      id: noteId,
      transcript,
      summary: extraction.summary,
      audioUrl,
      source,
      taskIds: createdTasks.map((t) => t.id),
    });

    return NextResponse.json({ note, tasks: createdTasks }, { status: 201 });
  } catch (err) {
    console.error("[notes] failed to summarize/extract tasks:", err);
    const message = err instanceof Error ? err.message : "Failed to summarize note";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
