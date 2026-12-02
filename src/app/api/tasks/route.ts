import { NextRequest, NextResponse } from "next/server";
import { createTasks, listAllTasks, listTasks } from "@/lib/storage";
import { blankTask } from "@/lib/task-logic";
import { createTaskSchema, formatZodError } from "@/lib/validation";

export async function GET(req: NextRequest) {
  const all = req.nextUrl.searchParams.has("deleted");
  return NextResponse.json({ tasks: await (all ? listAllTasks() : listTasks()) });
}

export async function POST(req: NextRequest) {
  const parsed = createTaskSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }
  const [task] = await createTasks([{ ...blankTask(parsed.data.title), ...parsed.data }]);
  return NextResponse.json({ task }, { status: 201 });
}
