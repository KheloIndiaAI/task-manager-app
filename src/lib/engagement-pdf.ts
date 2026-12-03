import path from "node:path";
import PDFDocument from "pdfkit";
import {
  buildDay,
  SHEET,
  SHEET_COLOR,
  subjectRuns,
  UNSCHEDULED_HEADING,
  unscheduledText,
  whenSize,
  type EngagementSheet,
  type SheetDay,
  type SheetRun,
} from "./engagement-sheet";

// Carlito has the same letter widths as Calibri, which can't be embedded. Notes can be
// written in Hindi, which Carlito doesn't cover.
// Each path is written out in full so that the build bundles only these two files.
const LATIN = path.join(process.cwd(), "node_modules/@fontsource/carlito/files/carlito-latin-700-normal.woff");
const DEVANAGARI = path.join(
  process.cwd(),
  "node_modules/@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-700-normal.woff"
);

const PAGE = { width: 595.28, height: 841.89, top: 36, bottom: 36 };
const LINE_HEIGHT = 1.2207;
const BASELINE = 0.952;
const RULE = 0.75;
const VENUE_X = 1.5;

type Doc = InstanceType<typeof PDFDocument>;

interface Piece extends SheetRun {
  font: string;
  width: number;
}

function pieces(doc: Doc, text: string, color: string, size: number): Piece[] {
  return (text.match(/[ऀ-ॿ‌‍]+|[^ऀ-ॿ‌‍]+/g) ?? []).map((part) => {
    const font = /[ऀ-ॿ]/.test(part) ? DEVANAGARI : LATIN;
    return { text: part, color, font, width: doc.font(font).fontSize(size).widthOfString(part) };
  });
}

const widthOf = (line: Piece[]) => line.reduce((sum, piece) => sum + piece.width, 0);

/** Wraps at spaces, and inside a word only when the word is wider than the column. */
function wrap(doc: Doc, runs: SheetRun[], size: number, width: number): Piece[][] {
  const lines: Piece[][] = [[]];
  const add = (text: string, color: string) => {
    const next = pieces(doc, text, color, size);
    const line = lines[lines.length - 1];
    if (widthOf(line) + widthOf(pieces(doc, text.trimEnd(), color, size)) <= width) {
      line.push(...next);
    } else if (line.length > 0) {
      lines.push([]);
      add(text.trimStart(), color);
    } else if ([...text].length > 1) {
      for (const character of text) add(character, color);
    } else {
      line.push(...next);
    }
  };
  for (const run of runs) for (const word of run.text.match(/\s*\S+\s*/g) ?? []) add(word, run.color);
  return lines;
}

function drawLines(doc: Doc, lines: Piece[][], size: number, x: number, y: number, width: number, center = false) {
  lines.forEach((line, index) => {
    const trimmed = line.map((piece, i) =>
      i === line.length - 1 ? pieces(doc, piece.text.trimEnd(), piece.color, size) : [piece]
    ).flat();
    let left = center ? x + (width - widthOf(trimmed)) / 2 : x;
    const baseline = y + (index * LINE_HEIGHT + BASELINE) * size;
    for (const piece of trimmed) {
      doc.font(piece.font).fontSize(size).fillColor(piece.color);
      doc.text(piece.text, left, baseline, { lineBreak: false, baseline: "alphabetic" });
      left += piece.width;
    }
  });
}

interface MeasuredDay {
  day: SheetDay;
  rows: { when: Piece[][]; subject: Piece[][]; venue: Piece[][]; height: number }[];
  height: number;
}

function measure(doc: Doc, day: SheetDay): MeasuredDay {
  const inner = (column: number) => SHEET.columns[column] - SHEET.cellLeft - SHEET.cellRight;
  const rows = day.lines.map((line) => {
    const whenRuns: SheetRun[] = [];
    if (line.date) whenRuns.push({ text: line.time ? `${line.date} ` : line.date, color: SHEET_COLOR.date });
    if (line.time) whenRuns.push({ text: line.time, color: SHEET_COLOR.time });
    const when = wrap(doc, whenRuns, whenSize(line), inner(0));
    const subject = wrap(doc, line.entry ? subjectRuns(line.entry) : [], SHEET.entrySize, inner(1));
    const venue = wrap(
      doc,
      line.venue ? [{ text: line.venue.text, color: SHEET_COLOR.venue }] : [],
      SHEET.smallSize,
      SHEET.columns[2] - VENUE_X * 2
    );
    return { when, subject, venue, height: Math.max(when.length, subject.length) * SHEET.entrySize * LINE_HEIGHT };
  });
  day.lines.forEach((line, index) => {
    if (!line.venue) return;
    const covered = rows.slice(index, index + line.venue.span);
    const missing =
      rows[index].venue.length * SHEET.smallSize * LINE_HEIGHT - covered.reduce((sum, row) => sum + row.height, 0);
    if (missing > 0) covered[covered.length - 1].height += missing;
  });
  return { day, rows, height: SHEET.cellTop + SHEET.cellBottom + rows.reduce((sum, row) => sum + row.height, 0) };
}

/** Days stay in one piece; one too long for a whole page is split and its date repeated. */
function fitToPage(doc: Doc, day: SheetDay, room: number): MeasuredDay[] {
  const measured = measure(doc, day);
  const entries = day.lines.flatMap((line) => line.entry ?? []);
  if (measured.height <= room || entries.length === 1) return [measured];
  const middle = Math.ceil(entries.length / 2);
  return [entries.slice(0, middle), entries.slice(middle)].flatMap((part) =>
    fitToPage(doc, buildDay(day.date, part), room)
  );
}

export function engagementPdf(sheet: EngagementSheet): Promise<Uint8Array<ArrayBuffer>> {
  const doc = new PDFDocument({
    size: [PAGE.width, PAGE.height],
    margin: 0,
    font: LATIN,
    info: { Title: "Engagement", Creator: "Engage" },
  });
  const chunks: Buffer[] = [];
  const finished = new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(new Uint8Array(Buffer.concat(chunks))));
    doc.on("error", reject);
  });

  const total = SHEET.columns.reduce((sum, column) => sum + column, 0);
  const left = (PAGE.width - total) / 2;
  const edges = [left, left + SHEET.columns[0], left + SHEET.columns[0] + SHEET.columns[1], left + total];
  const rule = (x1: number, y1: number, x2: number, y2: number, color: string) =>
    doc.moveTo(x1, y1).lineTo(x2, y2).lineWidth(RULE).strokeColor(color).stroke();

  const drawHeader = (y: number): number => {
    const bottom = y + SHEET.headerHeight;
    doc.rect(left, y, total, SHEET.headerHeight).fill(SHEET_COLOR.header);
    SHEET.headings.forEach((heading, column) => {
      const lines = [pieces(doc, heading, "#ffffff", SHEET.headingSize)];
      const top = y + (SHEET.headerHeight - SHEET.headingSize * LINE_HEIGHT) / 2;
      drawLines(doc, lines, SHEET.headingSize, edges[column], top, SHEET.columns[column], true);
    });
    rule(left, y, edges[3], y, SHEET_COLOR.columnLine);
    for (const x of edges) rule(x, y, x, bottom, SHEET_COLOR.columnLine);
    return bottom;
  };

  const drawDay = ({ day, rows, height }: MeasuredDay, top: number) => {
    const bottom = top + height;
    doc.rect(left, top, total, height).fill(day.fill);
    let y = top + SHEET.cellTop;
    rows.forEach((row, index) => {
      drawLines(doc, row.when, whenSize(day.lines[index]), edges[0] + SHEET.cellLeft, y, SHEET.columns[0]);
      drawLines(doc, row.subject, SHEET.entrySize, edges[1] + SHEET.cellLeft, y, SHEET.columns[1]);
      const span = day.lines[index].venue?.span ?? 0;
      if (span > 0) {
        const block = rows.slice(index, index + span).reduce((sum, item) => sum + item.height, 0);
        const textHeight = row.venue.length * SHEET.smallSize * LINE_HEIGHT;
        const venueTop = y + (block - textHeight) / 2;
        drawLines(doc, row.venue, SHEET.smallSize, edges[2], venueTop, SHEET.columns[2], true);
      }
      y += row.height;
    });
    for (const at of [top, bottom]) {
      rule(left, at, edges[2], at, SHEET_COLOR.rowLine);
      rule(edges[2], at, edges[3], at, SHEET_COLOR.venueLine);
    }
    for (const x of edges.slice(0, 2)) rule(x, top, x, bottom, SHEET_COLOR.columnLine);
    for (const x of edges.slice(2)) rule(x, top, x, bottom, SHEET_COLOR.venueLine);
  };

  const pageEnd = PAGE.height - PAGE.bottom;
  const title = [pieces(doc, "ENGAGEMENT", SHEET_COLOR.header, SHEET.headingSize)];
  drawLines(doc, title, SHEET.headingSize, left, PAGE.top, total, true);
  let y = PAGE.top + SHEET.headingSize * LINE_HEIGHT + 8;

  if (sheet.days.length > 0) {
    y = drawHeader(y);
    const fullPage = pageEnd - PAGE.top - SHEET.headerHeight;
    for (const day of sheet.days.flatMap((item) => fitToPage(doc, item, fullPage))) {
      if (y + day.height > pageEnd) {
        doc.addPage();
        y = drawHeader(PAGE.top);
      }
      drawDay(day, y);
      y += day.height;
    }
  }

  if (sheet.unscheduled.length > 0) {
    y += 12;
    for (const value of [UNSCHEDULED_HEADING, ...sheet.unscheduled.map(unscheduledText)]) {
      const lines = wrap(doc, [{ text: value, color: SHEET_COLOR.remark }], SHEET.smallSize, total - SHEET.cellLeft * 2);
      const height = lines.length * SHEET.smallSize * LINE_HEIGHT + 2;
      if (y + height > pageEnd) {
        doc.addPage();
        y = PAGE.top;
      }
      doc.rect(left, y, total, height).fill(SHEET_COLOR.shaded);
      drawLines(doc, lines, SHEET.smallSize, left + SHEET.cellLeft, y + 1, total);
      y += height;
    }
  }

  doc.end();
  return finished;
}
