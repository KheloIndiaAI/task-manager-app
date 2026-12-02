import { put } from "@vercel/blob";

/**
 * Stores an audio recording in Vercel Blob if a token is configured.
 * Returns null (and logs nothing) when Blob storage isn't set up —
 * recordings still get transcribed, they just aren't kept for playback.
 */
export async function maybeStoreAudio(file: Blob, filename: string): Promise<string | null> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return null;
  try {
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
    const result = await put(`recordings/${Date.now()}-${safeName}`, file, {
      access: "public",
      addRandomSuffix: true,
    });
    return result.url;
  } catch (err) {
    console.error("[blob] failed to store audio recording:", err);
    return null;
  }
}
