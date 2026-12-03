import type { Face, Measure } from "./sheet-layout";
import widths from "./sheet-widths.json";

const index = new Map([...widths.characters].map((character, at) => [character, at]));

// Hindi and other letters outside the table, on the wide side so the sheet never overflows.
const OTHER = 650;
const MARK = 250;

const faceWidths = ({ font, bold, italic }: Face) => widths[font][(italic ? 2 : 0) + (bold ? 1 : 0)];

/** Measures without the font files, so it works in the browser before they have loaded. */
export const measureByTable: Measure = (text, face) => {
  const table = faceWidths(face);
  let total = 0;
  for (const character of text) {
    const at = index.get(character);
    total += at === undefined ? (/\p{M}/u.test(character) ? MARK : OTHER) : table[at];
  }
  return total / 1000;
};
