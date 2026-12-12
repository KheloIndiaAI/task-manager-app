import path from "node:path";
import PDFDocument from "pdfkit";
import {
  buildDay,
  SHEET,
  SHEET_COLOR,
  type EngagementSheet,
  type SheetContent,
  type SheetDay,
} from "./engagement-sheet";
import type { SheetFont } from "./rich-text";
import {
  BOX_INSET,
  fitSheet,
  innerWidths,
  layoutBox,
  layoutDay,
  layoutHead,
  LINE_HEIGHT,
  PAGE,
  RULE,
  textHeight,
  TOTAL,
  type Face,
  type LaidDay,
  type LaidLine,
  type Measure,
} from "./sheet-layout";

// Free fonts with the same letter widths as Calibri, Arial, Times New Roman and Cambria, which can't
// be embedded. Each path is written out in full so that the build bundles only these files.
const FONTS: Record<SheetFont, [regular: string, bold: string, italic: string, boldItalic: string]> = {
  Calibri: [
    path.join(process.cwd(), "node_modules/@fontsource/carlito/files/carlito-latin-400-normal.woff"),
    path.join(process.cwd(), "node_modules/@fontsource/carlito/files/carlito-latin-700-normal.woff"),
    path.join(process.cwd(), "node_modules/@fontsource/carlito/files/carlito-latin-400-italic.woff"),
    path.join(process.cwd(), "node_modules/@fontsource/carlito/files/carlito-latin-700-italic.woff"),
  ],
  Arial: [
    path.join(process.cwd(), "node_modules/@fontsource/arimo/files/arimo-latin-400-normal.woff"),
    path.join(process.cwd(), "node_modules/@fontsource/arimo/files/arimo-latin-700-normal.woff"),
    path.join(process.cwd(), "node_modules/@fontsource/arimo/files/arimo-latin-400-italic.woff"),
    path.join(process.cwd(), "node_modules/@fontsource/arimo/files/arimo-latin-700-italic.woff"),
  ],
  "Times New Roman": [
    path.join(process.cwd(), "node_modules/@fontsource/tinos/files/tinos-latin-400-normal.woff"),
    path.join(process.cwd(), "node_modules/@fontsource/tinos/files/tinos-latin-700-normal.woff"),
    path.join(process.cwd(), "node_modules/@fontsource/tinos/files/tinos-latin-400-italic.woff"),
    path.join(process.cwd(), "node_modules/@fontsource/tinos/files/tinos-latin-700-italic.woff"),
  ],
  Cambria: [
    path.join(process.cwd(), "node_modules/@fontsource/caladea/files/caladea-latin-400-normal.woff"),
    path.join(process.cwd(), "node_modules/@fontsource/caladea/files/caladea-latin-700-normal.woff"),
    path.join(process.cwd(), "node_modules/@fontsource/caladea/files/caladea-latin-400-italic.woff"),
    path.join(process.cwd(), "node_modules/@fontsource/caladea/files/caladea-latin-700-italic.woff"),
  ],
};

// Notes can be written in Hindi, which none of those cover.
const DEVANAGARI = [
  path.join(process.cwd(), "node_modules/@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-400-normal.woff"),
  path.join(process.cwd(), "node_modules/@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-700-normal.woff"),
];

const BASELINE = 0.952;

type Doc = InstanceType<typeof PDFDocument>;

/** The text in stretches that one font file covers. */
function byScript(text: string, { font, bold, italic }: Face): { text: string; font: string }[] {
  return (text.match(/[ऀ-ॿ‌‍]+|[^ऀ-ॿ‌‍]+/g) ?? []).map((part) => ({
    text: part,
    font: /[ऀ-ॿ]/.test(part) ? DEVANAGARI[bold ? 1 : 0] : FONTS[font][(italic ? 2 : 0) + (bold ? 1 : 0)],
  }));
}

function newDocument(): Doc {
  const doc = new PDFDocument({
    // Kept until the end, so that each page can be numbered once their count is known.
    bufferPages: true,
    size: [PAGE.width, PAGE.height],
    margin: 0,
    font: FONTS.Calibri[1],
    info: { Title: "Engagement", Creator: "Engage" },
  });
  // For letters drawn joined, such as "ti", pdfkit writes both codes with a space between. Chrome and
  // Edge stop reading at the space, so "Meeting" would be found and copied as "Meetng".
  const ref = doc.ref.bind(doc);
  doc.ref = (data) => {
    const object = ref(data);
    const end = object.end.bind(object);
    object.end = (chunk) =>
      end(
        typeof chunk === "string" && chunk.includes("begincmap")
          ? chunk.replace(/<[0-9a-f ]+>/g, (code) => code.replaceAll(" ", ""))
          : chunk
      );
    return object;
  };
  return doc;
}

function pdfMeasure(doc: Doc): Measure {
  // Fitting to one page measures the same words many times over.
  const known = new Map<string, number>();
  return (text, face) =>
    byScript(text, face).reduce((sum, part) => {
      const key = `${part.font}|${part.text}`;
      let width = known.get(key);
      if (width === undefined) {
        width = doc.font(part.font).fontSize(100).widthOfString(part.text) / 100;
        known.set(key, width);
      }
      return sum + width;
    }, 0);
}

/** The same one-page fit as on screen, measured with the real font files. */
export const fitSheetForFile = (content: SheetContent): EngagementSheet => fitSheet(content, pdfMeasure(newDocument()));

function drawLines(doc: Doc, measure: Measure, lines: LaidLine[], x: number, top: number, width: number) {
  let y = top;
  for (const line of lines) {
    const height = line.size * LINE_HEIGHT;
    const baseline = y + line.size * BASELINE;
    let left = x + (width - line.width) * { left: 0, center: 0.5, right: 1 }[line.align];
    const end = left + line.width;
    for (const piece of line.pieces) {
      const visible = Math.max(0, Math.min(piece.width, end - left));
      if (piece.highlight && visible > 0) doc.rect(left, y, visible, height).fill(piece.highlight);
      let at = left;
      for (const part of byScript(piece.text, piece)) {
        doc.font(part.font).fontSize(piece.size).fillColor(piece.color);
        doc.text(part.text, at, baseline, { lineBreak: false, baseline: "alphabetic" });
        at += measure(part.text, piece) * piece.size;
      }
      if (piece.underline && visible > 0) {
        doc.rect(left, baseline + piece.size * 0.1, visible, piece.size * 0.07).fill(piece.color);
      }
      if (piece.strike && visible > 0) {
        doc.rect(left, baseline - piece.size * 0.3, visible, piece.size * 0.07).fill(piece.color);
      }
      left += piece.width;
    }
    y += height;
  }
}

/** Only a sheet that can't be made small enough for one page gets here: a long day is split, its date repeated. */
function splitToPage(measure: Measure, sheet: EngagementSheet, day: SheetDay, room: number): LaidDay[] {
  const laid = layoutDay(day, measure);
  if (laid.height <= room || day.entries.length === 1) return [laid];
  const middle = Math.ceil(day.entries.length / 2);
  return [day.entries.slice(0, middle), day.entries.slice(middle)].flatMap((part) =>
    splitToPage(measure, sheet, buildDay(day.date, part, sheet.content.format, day.scale, day.spaced), room)
  );
}

/** With `pageNumbers` false, as for the picture, whose pages are joined into one, the pages are not numbered. */
export function engagementPdf(sheet: EngagementSheet, { pageNumbers = true } = {}): Promise<Uint8Array<ArrayBuffer>> {
  const doc = newDocument();
  const measure = pdfMeasure(doc);
  const chunks: Buffer[] = [];
  const finished = new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(new Uint8Array(Buffer.concat(chunks))));
    doc.on("error", reject);
  });

  const left = (PAGE.width - TOTAL) / 2;
  const right = left + TOTAL;
  const inner = innerWidths(sheet.scale.page.when);
  const columns = [inner[0] + SHEET.cellLeft + SHEET.cellRight, inner[1] + SHEET.cellLeft + SHEET.cellRight];
  const edges = [left, left + columns[0], left + columns[0] + columns[1], right];
  const pageEnd = PAGE.height - PAGE.bottom;
  const draw = (lines: LaidLine[], x: number, y: number, width: number) => drawLines(doc, measure, lines, x, y, width);
  const rule = (x1: number, y1: number, x2: number, y2: number, color: string, width = RULE) =>
    doc.moveTo(x1, y1).lineTo(x2, y2).lineWidth(width).strokeColor(color).stroke();
  const HAIR = 0.5;

  const head = layoutHead(sheet, measure);
  /** The title, with when it was last updated on the right, and the rule under them. */
  const drawTitle = (y: number): number => {
    draw(head.title, left, y, TOTAL - head.stampWidth);
    if (head.stamp.length > 0) {
      draw(head.stamp, right - head.stampWidth, y + textHeight(head.title) - textHeight(head.stamp), head.stampWidth);
    }
    const ruleAt = y + head.titleHeight + SHEET.titleRule / 2;
    rule(left, ruleAt, right, ruleAt, SHEET_COLOR.header, SHEET.titleRule);
    return y + head.titleHeight + SHEET.titleRule + head.gap;
  };
  const drawHeader = (y: number): number => {
    const bottom = y + head.headerHeight;
    head.headings.forEach((lines, column) =>
      draw(lines, edges[column] + (column === 2 ? SHEET.venueSide : SHEET.cellLeft), bottom - textHeight(lines) - 3, inner[column])
    );
    rule(left, bottom + RULE / 2, right, bottom + RULE / 2, SHEET_COLOR.headLine);
    return bottom + RULE;
  };

  const drawDay = ({ day, rows, top: gap }: LaidDay, top: number) => {
    let y = top + gap;
    let firstMeeting = true;
    let venueFrom: number | null = null;
    for (const row of rows) {
      if (row.band) {
        doc.rect(left, y, TOTAL, row.height).fill(day.fill);
        draw(row.when, left + SHEET.cellLeft, y + row.pad, TOTAL - SHEET.cellLeft - SHEET.cellRight);
        firstMeeting = true;
      } else {
        if (!firstMeeting) rule(left, y, right, y, SHEET_COLOR.hairline, HAIR);
        venueFrom ??= y;
        firstMeeting = false;
        draw(row.when, edges[0] + SHEET.cellLeft, y + row.pad, inner[0]);
        draw(row.subject, edges[1] + SHEET.cellLeft, y + row.pad, inner[1]);
        draw(row.venue, edges[2] + SHEET.venueSide, y + row.pad, inner[2]);
      }
      y += row.height;
    }
    if (venueFrom !== null) rule(edges[2], venueFrom, edges[2], y, SHEET_COLOR.hairline, HAIR);
  };

  let y = drawHeader(drawTitle(PAGE.top));
  // A page after the first has the title and the headings again, so that it reads on its own.
  const newPage = () => {
    doc.addPage();
    y = drawHeader(drawTitle(PAGE.top));
  };

  const fullPage = pageEnd - head.height - PAGE.top;
  for (const day of sheet.days.flatMap((item) => splitToPage(measure, sheet, item, fullPage))) {
    if (y + day.height > pageEnd) newPage();
    drawDay(day, y);
    y += day.height;
  }

  const box = layoutBox(sheet.box, sheet.scale.box.space, measure);
  if (box) {
    if (y + box.height > pageEnd && y > PAGE.top + head.height) newPage();
    const top = y + box.gap;
    const height = box.height - box.gap;
    doc.rect(left, top, TOTAL, height).fill(SHEET_COLOR.box);
    doc.rect(left + RULE / 2, top + RULE / 2, TOTAL - RULE, height - RULE).lineWidth(RULE).strokeColor(SHEET_COLOR.hairline).stroke();
    doc.rect(left, top, SHEET.boxBar, height).fill(SHEET_COLOR.header);
    const x = left + BOX_INSET;
    let at = top + box.top;
    for (const row of box.rows) {
      if (row.kind === "wide") {
        draw(row.lines, x, at, TOTAL - BOX_INSET - 8);
      } else if (row.kind === "notes") {
        row.cells.forEach((lines, index) => draw(lines, x + (index > 0 ? row.widths[0] + SHEET.noteGap : 0), at, row.widths[index]));
      } else {
        draw(row.subject, x, at, edges[2] - x - SHEET.cellRight);
        draw(row.venue, edges[2] + SHEET.venueSide, at, inner[2]);
      }
      at += row.height;
    }
  }

  // "Page 1 of 2" at the foot of each page, only when there is more than one.
  const { start, count } = doc.bufferedPageRange();
  if (pageNumbers && count > 1) {
    for (let page = start; page < start + count; page++) {
      doc.switchToPage(page);
      const label = `Page ${page - start + 1} of ${count}`;
      doc.font(FONTS.Calibri[0]).fontSize(8).fillColor(SHEET_COLOR.stamp);
      const width = doc.widthOfString(label);
      doc.text(label, right - width, PAGE.height - PAGE.bottom + 10, { lineBreak: false });
    }
  }

  doc.end();
  return finished;
}
