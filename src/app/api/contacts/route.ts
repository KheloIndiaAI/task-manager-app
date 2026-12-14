import { NextRequest, NextResponse } from "next/server";
import { listContacts, saveContacts } from "@/lib/storage";
import { createContactSchema, formatZodError } from "@/lib/validation";

export async function GET() {
  return NextResponse.json({ contacts: await listContacts() });
}

/** Adds someone by hand. Someone already in the book with the same number or email address gains what is new. */
export async function POST(req: NextRequest) {
  const parsed = createContactSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }
  const [contact] = await saveContacts([parsed.data]);
  // Nothing changed: everything given is already in the book.
  if (!contact) return NextResponse.json({ contact: null }, { status: 200 });
  return NextResponse.json({ contact }, { status: 201 });
}
