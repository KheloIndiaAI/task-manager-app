import { createCanvas, loadImage } from "@napi-rs/canvas";
import { describe, expect, it } from "vitest";
import { engagementImage, IMAGE_WIDTH, MAX_BYTES } from "./engagement-image";
import { blankEngagement } from "./engagement-logic";
import { fitSheetForFile } from "./engagement-pdf";
import { EMPTY_FORMAT, sheetContent } from "./engagement-sheet";
import { PAGE } from "./sheet-layout";
import type { Engagement } from "./types";

const entries = (count: number): Engagement[] =>
  Array.from({ length: count }, (_, index) => ({
    ...blankEngagement(`Review meeting ${index + 1} on the sports budget with the federations`),
    id: String(index),
    date: `2026-12-${String(4 + (index % 20)).padStart(2, "0")}`,
    time: "10:00 AM",
    venue: "Shastri Bhawan, Delhi",
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
  }));

const render = (count: number) => engagementImage(fitSheetForFile(sheetContent(entries(count), EMPTY_FORMAT, "2026-12-03", 0)));

async function pixels(png: Uint8Array) {
  const image = await loadImage(Buffer.from(png));
  const canvas = createCanvas(image.width, image.height);
  canvas.getContext("2d").drawImage(image, 0, 0);
  const { data } = canvas.getContext("2d").getImageData(0, 0, image.width, image.height);
  const row = new Uint32Array(data.buffer, data.byteOffset, data.length / 4);
  const blank = (y: number) => row.subarray(y * image.width, (y + 1) * image.width).every((pixel) => pixel === 0xffffffff);
  return { width: image.width, height: image.height, blank };
}

const onePage = Math.ceil((IMAGE_WIDTH * PAGE.height) / PAGE.width);
const margin = Math.round((PAGE.top * IMAGE_WIDTH) / PAGE.width);

describe("engagementImage", () => {
  it("is a 4K-wide PNG of the sheet, with the same margin above and below", { timeout: 30_000 }, async () => {
    const png = await render(12);
    expect([...png.subarray(1, 4)].map((code) => String.fromCharCode(code)).join("")).toBe("PNG");
    const { width, height, blank } = await pixels(png);
    expect(width).toBe(3840);
    expect(height).toBeLessThanOrEqual(onePage);
    expect(height).toBeGreaterThan(onePage * 0.9);
    // The same white margin above and below the sheet.
    expect(blank(margin - 1) && blank(height - margin)).toBe(true);
    expect(blank(margin) || blank(height - margin - 1)).toBe(false);
  });

  it("continues a sheet too long for one page below it", { timeout: 60_000 }, async () => {
    const { width, height } = await pixels(await render(150));
    expect(width).toBe(3840);
    expect(height).toBeGreaterThan(onePage);
  });

  it("draws a far longer sheet narrower rather than make a file too big to send", { timeout: 120_000 }, async () => {
    const png = await render(450);
    const { width, height } = await pixels(png);
    expect(png.length).toBeLessThanOrEqual(MAX_BYTES);
    expect(width).toBeLessThan(3840);
    expect(height / width).toBeGreaterThan((PAGE.height / PAGE.width) * 2);
  });

  it("prints as wide as the PDF's page", { timeout: 30_000 }, async () => {
    const png = await render(3);
    const at = Buffer.from(png).indexOf("pHYs");
    const perMetre = Buffer.from(png).readUInt32BE(at + 4);
    expect((3840 / perMetre) * 39.3701 * 72).toBeCloseTo(PAGE.width, -1);
  });
});
