import { NextRequest, NextResponse } from "next/server";
import { GroqError, transcribeAudio } from "@/lib/groq";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const file = (await req.formData().catch(() => null))?.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "No audio was received. Try again." }, { status: 400 });
  }
  try {
    return NextResponse.json({ transcript: await transcribeAudio(file, file.name || "recording.webm") });
  } catch (err) {
    console.error("[transcribe] failed:", err);
    const error = err instanceof GroqError ? err.message : "Transcription didn't work. Try again in a moment.";
    return NextResponse.json({ error }, { status: 502 });
  }
}
