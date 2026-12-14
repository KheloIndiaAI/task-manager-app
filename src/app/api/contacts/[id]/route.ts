import { NextRequest, NextResponse } from "next/server";
import { updateContact } from "@/lib/storage";
import { formatZodError, patchContactSchema } from "@/lib/validation";

type Context = { params: Promise<{ id: string }> };

const notFound = () => NextResponse.json({ error: "contact not found" }, { status: 404 });

export async function PATCH(req: NextRequest, { params }: Context) {
  const parsed = patchContactSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }
  const contact = await updateContact((await params).id, parsed.data);
  return contact ? NextResponse.json({ contact }) : notFound();
}

/** Deleting keeps the record, marked deleted, so that it can be brought back. */
export async function DELETE(_req: NextRequest, { params }: Context) {
  const contact = await updateContact((await params).id, { deletedAt: new Date().toISOString() });
  return contact ? NextResponse.json({ contact }) : notFound();
}
