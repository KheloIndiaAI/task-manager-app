import { NextRequest, NextResponse } from "next/server";
import { purgeTask, updateTask } from "@/lib/storage";
import { changeTask } from "@/lib/task-actions";
import { formatZodError, patchTaskSchema } from "@/lib/validation";

type Context = { params: Promise<{ id: string }> };

const notFound = () => NextResponse.json({ error: "task not found" }, { status: 404 });

export async function PATCH(req: NextRequest, { params }: Context) {
  const parsed = patchTaskSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }
  const change = await changeTask((await params).id, parsed.data);
  return change ? NextResponse.json(change) : notFound();
}

/** Moves the task to "Recently deleted", or removes it for good with ?permanent=1. */
export async function DELETE(req: NextRequest, { params }: Context) {
  const { id } = await params;
  if (req.nextUrl.searchParams.get("permanent") === "1") {
    return (await purgeTask(id)) ? NextResponse.json({ ok: true }) : notFound();
  }
  const task = await updateTask(id, { deletedAt: new Date().toISOString() });
  return task ? NextResponse.json({ task }) : notFound();
}
