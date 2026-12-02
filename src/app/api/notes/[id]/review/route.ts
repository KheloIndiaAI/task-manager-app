import { NextRequest, NextResponse } from "next/server";
import { reviewNote } from "@/lib/note-actions";
import { formatZodError, reviewNoteSchema } from "@/lib/validation";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const parsed = reviewNoteSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }
  const result = await reviewNote((await params).id, parsed.data.accepted);
  if (!result) return NextResponse.json({ error: "note not found" }, { status: 404 });
  return NextResponse.json(result);
}
