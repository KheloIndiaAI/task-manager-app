import type { Canvas } from "@napi-rs/canvas";
import { engagementPdf } from "./engagement-pdf";
import type { EngagementSheet } from "./engagement-sheet";
import { PAGE } from "./sheet-layout";

/** 4K across, so the smallest text stays sharp when the picture is zoomed in on or cropped. */
export const IMAGE_WIDTH = 3840;
/** Vercel sends back at most 4.5 MB, so only a sheet far longer than usual is drawn narrower to fit. */
export const MAX_BYTES = 4_000_000;
const POINTS_PER_INCH = 72;
const WHITE = 0xffffffff;
// Without PNG's row filters (0x08), text on flat colour comes out about a third smaller, and faster.
const PNG_OPTIONS = { compressionLevel: 6, filters: 0x08 };

declare global {
  // pdf.js runs its worker's code on this thread when it finds it here, as there are no workers on the server.
  var pdfjsWorker: unknown;
}

type Libraries = [typeof import("pdfjs-dist/legacy/build/pdf.mjs"), typeof import("@napi-rs/canvas")];

// Loaded on first use, so the PDF and Word downloads don't wait for them.
let libraries: Promise<Libraries> | null = null;
function load(): Promise<Libraries> {
  libraries ??= (async () => {
    globalThis.pdfjsWorker = await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
    return Promise.all([import("pdfjs-dist/legacy/build/pdf.mjs"), import("@napi-rs/canvas")]);
  })().catch((error: unknown) => {
    libraries = null;
    throw error;
  });
  return libraries;
}

/** The first row with anything drawn on it, and the row after the last one. */
function drawnRows(canvas: Canvas): [number, number] | null {
  const { width, height } = canvas;
  const { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
  const pixels = new Uint32Array(data.buffer, data.byteOffset, data.length / 4);
  const blank = (y: number) => pixels.subarray(y * width, (y + 1) * width).every((pixel) => pixel === WHITE);
  let top = 0;
  while (top < height && blank(top)) top++;
  if (top === height) return null;
  let bottom = height;
  while (blank(bottom - 1)) bottom--;
  return [top, bottom];
}

/**
 * The PDF drawn as a PNG, so the picture matches it exactly. The empty end of the page is left off,
 * and a sheet too long for one page continues below it in the same picture.
 */
export async function engagementImage(sheet: EngagementSheet): Promise<Uint8Array<ArrayBuffer>> {
  const [{ getDocument, VerbosityLevel }, { createCanvas }] = await load();
  const task = getDocument({ data: await engagementPdf(sheet, { pageNumbers: false }), verbosity: VerbosityLevel.ERRORS });
  try {
    const pdf = await task.promise;
    const pages = await Promise.all(Array.from({ length: pdf.numPages }, (_, index) => pdf.getPage(index + 1)));

    const draw = async (width: number): Promise<Buffer> => {
      const scale = width / PAGE.width;
      const parts: { canvas: Canvas; top: number; bottom: number }[] = [];
      for (const page of pages) {
        const viewport = page.getViewport({ scale });
        const canvas = createCanvas(width, Math.ceil(viewport.height));
        await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport }).promise;
        const rows = drawnRows(canvas);
        if (rows) parts.push({ canvas, top: rows[0], bottom: rows[1] });
      }
      // The PDF's own top margin, kept above and below the sheet.
      const margin = Math.round(PAGE.top * scale);
      const height = margin * 2 + parts.reduce((sum, { top, bottom }) => sum + bottom - top, 0);
      const image = createCanvas(width, height);
      const context = image.getContext("2d");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, width, height);
      let y = margin;
      for (const { canvas, top, bottom } of parts) {
        context.drawImage(canvas, 0, top, width, bottom - top, 0, y, width, bottom - top);
        y += bottom - top;
      }
      // Pixels per inch that print the picture as wide as the PDF's page.
      return image.encode("png", { ...PNG_OPTIONS, resolution: scale * POINTS_PER_INCH });
    };

    let width = IMAGE_WIDTH;
    let png = await draw(width);
    // The file grows with the number of pixels, so a width that much smaller is tried.
    for (let tries = 0; png.length > MAX_BYTES && tries < 6; tries++) {
      width = Math.floor(width * Math.sqrt(MAX_BYTES / png.length) * 0.95);
      png = await draw(width);
    }
    return new Uint8Array(png);
  } finally {
    await task.destroy();
  }
}
