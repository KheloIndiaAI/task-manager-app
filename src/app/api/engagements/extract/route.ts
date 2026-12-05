import { NextRequest, NextResponse } from "next/server";
import { addFromText } from "@/lib/engagement-capture";
import { GroqError } from "@/lib/groq";
import { captureSchema, formatZodError } from "@/lib/validation";

// Long text is read in parts, one AI request each.
export const maxDuration = 60;

/** Adds the meetings, calls and travel found in typed, pasted or transcribed text to the sheet. */
export async function POST(req: NextRequest) {
  const parsed = captureSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }
  try {
    return NextResponse.json({ engagements: await addFromText(parsed.data.text) }, { status: 201 });
  } catch (err) {
    console.error("[engagements] reading text failed:", err);
    const error = err instanceof GroqError ? err.message : "Reading that didn't work. Try again in a moment.";
    return NextResponse.json({ error }, { status: 502 });
  }
}
