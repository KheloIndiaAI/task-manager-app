interface Size {
  width: number;
  height: number;
}

export interface Pixels extends Size {
  data: Uint8ClampedArray<ArrayBuffer>;
}

/** Keeps the result under the 16.7 million pixels an iPhone's canvas can hold. */
export const MAX_PIXELS = 16_000_000;
const MAX_SCALE = 4;

// In pixels of the original picture: the blur that edges are compared with, and how far
// around a pixel its allowed colours are gathered from.
const BLUR = 0.85;
const REACH = 2;
// Stronger than this starts to close up letters in the smallest text.
const STRENGTH = 0.8;
// Differences smaller than this are treated as JPEG noise and left alone.
const NOISE = 10;

export function enhanceScale(width: number, height: number): number {
  return Math.min(MAX_SCALE, Math.sqrt(MAX_PIXELS / (width * height)));
}

/** Catmull-Rom: sharper than a plain enlargement, without the ghost lines Lanczos leaves beside borders. */
function cubic(value: number): number {
  const x = Math.abs(value);
  if (x < 1) return 1.5 * x ** 3 - 2.5 * x ** 2 + 1;
  return x < 2 ? -0.5 * x ** 3 + 2.5 * x ** 2 - 4 * x + 2 : 0;
}

const gaussian = (x: number) => Math.exp((-x * x) / (2 * BLUR * BLUR));
const triangle = (x: number) => Math.max(0, 1 - Math.abs(x));

const TAPS = 6;

function samples(from: number, to: number, kernel: (x: number) => number) {
  const index = new Int32Array(to * TAPS);
  const weight = new Float32Array(to * TAPS);
  for (let out = 0; out < to; out++) {
    const center = ((out + 0.5) * from) / to - 0.5;
    const first = Math.floor(center) - 2;
    let sum = 0;
    for (let i = 0; i < TAPS; i++) {
      const value = kernel(center - first - i);
      index[out * TAPS + i] = Math.min(from - 1, Math.max(0, first + i));
      weight[out * TAPS + i] = value;
      sum += value;
    }
    for (let i = 0; i < TAPS; i++) weight[out * TAPS + i] /= sum;
  }
  return { index, weight };
}

/** Scales one colour channel up, giving back one output row at a time to save memory. */
function upscaler(source: Float32Array, from: Size, to: Size, kernel: (x: number) => number) {
  const across = samples(from.width, to.width, kernel);
  const down = samples(from.height, to.height, kernel);
  const wide = new Float32Array(to.width * from.height);
  for (let y = 0; y < from.height; y++) {
    for (let x = 0; x < to.width; x++) {
      let sum = 0;
      const start = x * TAPS;
      for (let i = start; i < start + TAPS; i++) sum += across.weight[i] * source[y * from.width + across.index[i]];
      wide[y * to.width + x] = sum;
    }
  }
  const row = new Float32Array(to.width);
  return (y: number): Float32Array => {
    row.fill(0);
    for (let i = y * TAPS; i < (y + 1) * TAPS; i++) {
      const start = down.index[i] * to.width;
      const weight = down.weight[i];
      if (Math.abs(weight) < 1e-4) continue;
      for (let x = 0; x < to.width; x++) row[x] += weight * wide[start + x];
    }
    return row;
  };
}

/** The lowest (or highest) value within REACH of each pixel. */
function spread(source: Float32Array, { width, height }: Size, highest: boolean): Float32Array {
  const rows = new Float32Array(source.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let best = source[y * width + x];
      for (let u = Math.max(0, x - REACH); u <= Math.min(width - 1, x + REACH); u++) {
        const value = source[y * width + u];
        if (highest ? value > best : value < best) best = value;
      }
      rows[y * width + x] = best;
    }
  }
  const out = new Float32Array(source.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let best = rows[y * width + x];
      for (let v = Math.max(0, y - REACH); v <= Math.min(height - 1, y + REACH); v++) {
        const value = rows[v * width + x];
        if (highest ? value > best : value < best) best = value;
      }
      out[y * width + x] = best;
    }
  }
  return out;
}

/**
 * Enlarges and sharpens a screenshot of text. Nothing is redrawn or guessed: each pixel is
 * limited to colours already found right beside it, so letters keep their shape and colour
 * and get no halo.
 */
export function enhanceImage(image: Pixels, scale: number = enhanceScale(image.width, image.height)): Pixels {
  const to = { width: Math.round(image.width * scale), height: Math.round(image.height * scale) };
  const out = new Uint8ClampedArray(to.width * to.height * 4).fill(255);

  for (let channel = 0; channel < 3; channel++) {
    const source = new Float32Array(image.width * image.height);
    for (let i = 0; i < source.length; i++) {
      const alpha = image.data[i * 4 + 3] / 255;
      source[i] = image.data[i * 4 + channel] * alpha + 255 * (1 - alpha);
    }
    const detail = upscaler(source, image, to, cubic);
    const blurred = upscaler(source, image, to, gaussian);
    const lowest = upscaler(spread(source, image, false), image, to, triangle);
    const highest = upscaler(spread(source, image, true), image, to, triangle);

    for (let y = 0; y < to.height; y++) {
      const a = detail(y);
      const b = blurred(y);
      const low = lowest(y);
      const high = highest(y);
      for (let x = 0; x < to.width; x++) {
        const edge = a[x] - b[x];
        const value = b[x] + edge * (1 + STRENGTH) * Math.min(1, (edge * edge) / (NOISE * NOISE));
        out[(y * to.width + x) * 4 + channel] = Math.min(high[x], Math.max(low[x], value));
      }
    }
  }
  return { data: out, width: to.width, height: to.height };
}
