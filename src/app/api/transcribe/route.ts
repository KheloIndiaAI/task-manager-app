import { NextRequest, NextResponse } from "next/server";
import { transcribeAudio } from "@/lib/groq";
import { maybeStoreAudio } from "@/lib/blob";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const file = form.get("file");

  if (!(file instanceof Blob)) {
    return NextResponse.json({ error: "file is required" }, { status: 400 });
  }

  const filename = (file as File).name || "recording.webm";

  try {
    const [transcript, audioUrl] = await Promise.all([
      transcribeAudio(file, filename),
      maybeStoreAudio(file, filename),
    ]);
    return NextResponse.json({ transcript, audioUrl });
  } catch (err) {
    console.error("[transcribe] failed:", err);
    const message = err instanceof Error ? err.message : "transcription failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
