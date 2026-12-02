import { NextRequest, NextResponse } from "next/server";
import { createTask, listTasks } from "@/lib/storage";
import { fallbackPriorityUrgency } from "@/lib/groq";
import { createTaskSchema, formatZodError } from "@/lib/validation";

export async function GET() {
  const tasks = await listTasks();
  return NextResponse.json({ tasks });
}

export async function POST(req: NextRequest) {
  const json = await req.json().catch(() => null);
  const parsed = createTaskSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }
  const { title, description, dueDate, priority, urgency } = parsed.data;

  const guess = fallbackPriorityUrgency(dueDate ?? null);

  const task = await createTask({
    title,
    description: description ?? "",
    status: "todo",
    priority: priority ?? guess.priority,
    urgency: urgency ?? guess.urgency,
    dueDate: dueDate ?? null,
    noteId: null,
  });

  return NextResponse.json({ task }, { status: 201 });
}
