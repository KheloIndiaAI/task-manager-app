// Writes src/lib/sheet-widths.json, the letter widths that let the browser work out whether the
// sheet fits one page. Run it again with `node scripts/sheet-widths.mjs` after changing a sheet font.
import { writeFileSync } from "node:fs";
import PDFDocument from "pdfkit";

const FONTS = { Calibri: "carlito", Arial: "arimo", "Times New Roman": "tinos", Cambria: "caladea" };
const STYLES = ["400-normal", "700-normal", "400-italic", "700-italic"];

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => String.fromCodePoint(from + index));
const characters = [...range(0x20, 0x7e), ...range(0xa0, 0xff), ..."–—‘’“”•…€"];

const doc = new PDFDocument();
const widths = Object.entries(FONTS).map(([name, slug]) => {
  const faces = STYLES.map((style) => {
    doc.font(`node_modules/@fontsource/${slug}/files/${slug}-latin-${style}.woff`).fontSize(1000);
    return `    ${JSON.stringify(characters.map((character) => Math.round(doc.widthOfString(character))))}`;
  });
  return `  ${JSON.stringify(name)}: [\n${faces.join(",\n")}\n  ]`;
});
writeFileSync(
  "src/lib/sheet-widths.json",
  `{\n  "characters": ${JSON.stringify(characters.join(""))},\n${widths.join(",\n")}\n}\n`
);
