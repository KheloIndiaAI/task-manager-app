import { describe, expect, it } from "vitest";
import { enhanceImage, enhanceScale, MAX_PIXELS, type Pixels } from "./enhance-image";

function picture(width: number, height: number, color: (x: number, y: number) => number[]): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(color(x, y), (y * width + x) * 4);
  return { data, width, height };
}

const at = (image: Pixels, x: number, y: number) => [...image.data.subarray((y * image.width + x) * 4, (y * image.width + x) * 4 + 4)];

describe("enhanceImage", () => {
  it("enlarges four times, or less when the result would be too big", () => {
    const result = enhanceImage(picture(20, 10, () => [255, 255, 255, 255]));
    expect([result.width, result.height]).toEqual([80, 40]);
    const scale = enhanceScale(4000, 3000);
    expect(4000 * scale * 3000 * scale).toBeCloseTo(MAX_PIXELS, -1);
  });

  it("leaves flat areas exactly as they were and shows transparency as white", () => {
    expect(at(enhanceImage(picture(12, 12, () => [252, 229, 205, 255])), 24, 24)).toEqual([252, 229, 205, 255]);
    expect(at(enhanceImage(picture(12, 12, () => [0, 0, 0, 0])), 24, 24)).toEqual([255, 255, 255, 255]);
  });

  it("steepens a soft edge without adding colours that weren't there", () => {
    const soft = [243, 243, 160, 80, 20, 20];
    const source = picture(12, 12, (x) => {
      const value = soft[Math.min(5, Math.max(0, x - 3))];
      return [value, value, value, 255];
    });
    const result = enhanceImage(source);
    const row = Array.from({ length: result.width }, (_, x) => at(result, x, 24)[0]);
    expect(Math.min(...row)).toBe(20);
    expect(Math.max(...row)).toBe(243);
    const steepest = Math.max(...row.slice(1).map((value, x) => row[x] - value));
    expect(steepest).toBeGreaterThan(80 / 4 + 5);
  });
});
