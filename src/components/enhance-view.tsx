"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, ImageUp, Loader2 } from "lucide-react";
import { MAX_PIXELS, type Pixels } from "@/lib/enhance-image";
import { btn } from "./ui";

interface Result {
  name: string;
  before: string;
  after: string;
  from: string;
  to: string;
}

function canvasOf(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser can't process images.");
  return { canvas, context };
}

async function readPixels(file: File): Promise<ImageData> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("That file couldn't be opened as an image. Use a PNG, JPG or WebP.");
  });
  const fit = Math.min(1, Math.sqrt(MAX_PIXELS / (bitmap.width * bitmap.height)));
  const { canvas, context } = canvasOf(Math.floor(bitmap.width * fit), Math.floor(bitmap.height * fit));
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

function runWorker({ data, width, height }: ImageData): Promise<Pixels> {
  const worker = new Worker(new URL("../lib/enhance-image.worker.ts", import.meta.url));
  return new Promise<Pixels>((resolve, reject) => {
    worker.onmessage = (event: MessageEvent<Pixels>) => resolve(event.data);
    worker.onerror = () => reject(new Error("The image couldn't be enhanced. Try a smaller one."));
    worker.postMessage({ data, width, height }, [data.buffer]);
  }).finally(() => worker.terminate());
}

async function toPng({ data, width, height }: Pixels): Promise<Blob> {
  const { canvas, context } = canvasOf(width, height);
  context.putImageData(new ImageData(data, width, height), 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("The enhanced image couldn't be saved. Try a smaller one.");
  return blob;
}

export function EnhanceView() {
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showOriginal, setShowOriginal] = useState(false);
  const working = useRef(false);

  const enhance = useCallback(async (file: File) => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError("");
    setShowOriginal(false);
    try {
      const source = await readPixels(file);
      const from = `${source.width} × ${source.height}`;
      const pixels = await runWorker(source);
      const png = await toPng(pixels);
      setResult({
        name: `${file.name.replace(/\.[^.]+$/, "") || "image"}-enhanced.png`,
        before: URL.createObjectURL(file),
        after: URL.createObjectURL(png),
        from,
        to: `${pixels.width} × ${pixels.height}`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      working.current = false;
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!result) return;
    return () => {
      URL.revokeObjectURL(result.before);
      URL.revokeObjectURL(result.after);
    };
  }, [result]);

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const file = [...(event.clipboardData?.files ?? [])].find((item) => item.type.startsWith("image/"));
      if (!file || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      void enhance(file);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [enhance]);

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="text-2xl font-semibold tracking-tight">Enhance image</h1>
      <p className="mt-1 text-sm text-muted">
        Makes a schedule screenshot larger and sharper. It&apos;s done on this device, so the image isn&apos;t uploaded.
      </p>

      <label
        className={`mt-5 flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-line-strong px-4 text-center focus-within:border-accent hover:bg-raised ${
          result ? "py-5" : "py-12"
        }`}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          const file = event.dataTransfer.files[0];
          if (file) void enhance(file);
        }}
      >
        {busy ? (
          <Loader2 className="h-8 w-8 animate-spin text-accent-ink" aria-hidden />
        ) : (
          <ImageUp className="h-8 w-8 text-accent-ink" aria-hidden />
        )}
        <span className="font-medium" role="status">
          {busy ? "Enhancing…" : result ? "Choose another image" : "Choose an image"}
        </span>
        <span className="text-sm text-muted">You can also drop one here or paste a screenshot.</span>
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void enhance(file);
          }}
        />
      </label>

      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-danger-soft p-3 text-sm text-danger">
          {error}
        </p>
      )}

      {result && (
        <section className="mt-5" aria-label="Result">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">
              {result.from} to {result.to} pixels
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={btn.secondary}
                aria-pressed={showOriginal}
                onClick={() => setShowOriginal((value) => !value)}
              >
                {showOriginal ? "Show enhanced" : "Show original"}
              </button>
              <a className={btn.primary} href={result.after} download={result.name}>
                <Download className="h-4 w-4" aria-hidden /> Download
              </a>
            </div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- a local blob, which next/image can't optimise */}
          <img
            src={showOriginal ? result.before : result.after}
            alt={showOriginal ? "Original image" : "Enhanced image"}
            className="w-full border border-line bg-white"
          />
        </section>
      )}
    </div>
  );
}
