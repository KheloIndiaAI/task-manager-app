import {
  assembleSheet,
  columnWidths,
  FULL_SCALE,
  resolveCell,
  SHEET,
  whenRuns,
  type EngagementSheet,
  type ResolvedRun,
  type Scale,
  type SheetCell,
  type SheetContent,
  type SheetDay,
} from "./engagement-sheet";
import type { Alignment, SheetFont } from "./rich-text";

export const PAGE = { width: 595.28, height: 841.89, top: 36, bottom: 36 };
export const LINE_HEIGHT = 1.2207;
/** The lines of the table. Word and the browser make room for the ones between days. */
export const RULE = 0.75;

// Word and the browser's own print layout round a little differently from the sums here.
const SLACK = 20;

export interface Face {
  font: SheetFont;
  bold: boolean;
  italic: boolean;
}

/** The width of some text in points when it is set at 1 point. */
export type Measure = (text: string, face: Face) => number;

export interface LaidLine {
  align: Alignment;
  pieces: (ResolvedRun & { width: number })[];
  /** Without the spaces at the end, which hang outside the column. */
  width: number;
  /** The largest text on the line. */
  size: number;
}

type ResolvedLine = ReturnType<typeof resolveCell>[number];

/** Splits before every word, so each part is a word and the spaces after it. A word can change style midway. */
function words(runs: ResolvedRun[]): ResolvedRun[][] {
  const result: ResolvedRun[][] = [];
  let afterSpace = true;
  for (const run of runs) {
    for (const text of run.text.match(/\s+|\S+/g) ?? []) {
      const isSpace = /^\s/.test(text);
      if ((afterSpace && !isSpace) || result.length === 0) result.push([]);
      result[result.length - 1].push({ ...run, text });
      afterSpace = isSpace;
    }
  }
  return result;
}

const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });

/** Wraps at spaces, and inside a word only when the word is wider than the column. */
export function layoutLines(lines: ResolvedLine[], width: number, measure: Measure): LaidLine[] {
  return lines.flatMap(({ align, runs, emptySize }) => {
    const laid: LaidLine["pieces"][] = [[]];
    const measured = (run: ResolvedRun) => ({ ...run, width: measure(run.text, run) * run.size });
    const total = (pieces: LaidLine["pieces"]) => pieces.reduce((sum, piece) => sum + piece.width, 0);
    const trimmed = (pieces: LaidLine["pieces"]) => {
      const end = pieces.findLastIndex((piece) => /\S/.test(piece.text));
      return total(pieces.slice(0, end + 1));
    };
    for (const word of words(runs)) {
      const pieces = word.map(measured);
      if (total(laid[laid.length - 1]) + trimmed(pieces) <= width) {
        laid[laid.length - 1].push(...pieces);
        continue;
      }
      if (laid[laid.length - 1].length > 0) laid.push([]);
      if (trimmed(pieces) <= width) {
        laid[laid.length - 1].push(...pieces);
        continue;
      }
      for (const run of word) {
        for (const { segment } of segmenter.segment(run.text)) {
          const piece = measured({ ...run, text: segment });
          const line = laid[laid.length - 1];
          if (line.length > 0 && /\S/.test(segment) && total(line) + piece.width > width) laid.push([piece]);
          else line.push(piece);
        }
      }
    }
    return laid.map((pieces) => ({
      align,
      pieces,
      width: trimmed(pieces),
      size: pieces.length > 0 ? Math.max(...pieces.map((piece) => piece.size)) : emptySize,
    }));
  });
}

export const textHeight = (lines: LaidLine[]): number => lines.reduce((sum, line) => sum + line.size * LINE_HEIGHT, 0);

export interface LaidRow {
  when: LaidLine[];
  subject: LaidLine[];
  venue: LaidLine[];
  /** The space above the text, inside the row. */
  pad: number;
  height: number;
  /** The day's band, whose date runs across the page. */
  band: boolean;
}

export interface LaidDay {
  day: SheetDay;
  rows: LaidRow[];
  /** The white space above the band. */
  top: number;
  height: number;
}

/** The width of the whole table. */
export const TOTAL = SHEET.columns.reduce((sum, column) => sum + column, 0);

/** The width the text in each column has: a venue keeps some room from the hairline beside it. */
export function innerWidths(when = 1): [number, number, number] {
  const columns = columnWidths(when);
  return [
    columns[0] - SHEET.cellLeft - SHEET.cellRight,
    columns[1] - SHEET.cellLeft - SHEET.cellRight,
    columns[2] - SHEET.venueSide - SHEET.cellRight,
  ];
}

export function layoutDay(day: SheetDay, measure: Measure): LaidDay {
  const inner = innerWidths(day.scale.when);
  const { space } = day.scale;
  const rows = day.lines.map((line): LaidRow => {
    if (line.date) {
      const when = layoutLines(whenRuns(line), TOTAL - SHEET.cellLeft - SHEET.cellRight, measure);
      const pad = SHEET.bandTop * space;
      return { when, subject: [], venue: [], pad, height: pad + textHeight(when) + SHEET.bandBottom * space, band: true };
    }
    const when = layoutLines(whenRuns(line), inner[0], measure);
    const subject = layoutLines(line.subject ? resolveCell(line.subject) : [], inner[1], measure);
    const venue = layoutLines(line.venue?.cell ? resolveCell(line.venue.cell) : [], inner[2], measure);
    const pad = SHEET.rowTop * space;
    const text = Math.max(textHeight(when), textHeight(subject), textHeight(venue));
    return { when, subject, venue, pad, height: pad + text + SHEET.rowBottom * space, band: false };
  });
  const top = SHEET.dayGap * space;
  return { day, rows, top, height: top + rows.reduce((sum, row) => sum + row.height, 0) };
}

export interface LaidHead {
  title: LaidLine[];
  /** "Updated ..." on the right of the title. */
  stamp: LaidLine[];
  stampWidth: number;
  /** The title's line, down to the rule under it. */
  titleHeight: number;
  headings: LaidLine[][];
  /** From the top of the page to the first day. */
  height: number;
  headerHeight: number;
  gap: number;
}

export function layoutHead(sheet: EngagementSheet, measure: Measure): LaidHead {
  const stamp = sheet.stamp ? layoutLines(resolveCell(sheet.stamp), TOTAL / 2, measure) : [];
  const stampWidth = Math.max(0, ...stamp.map((line) => line.width));
  const title = layoutLines(resolveCell(sheet.title), TOTAL - stampWidth - (stampWidth > 0 ? 12 : 0), measure);
  const titleHeight = Math.max(textHeight(title), textHeight(stamp)) + 3;
  const inner = innerWidths(sheet.scale.page.when);
  const headings = sheet.headings.map((cell, column) => layoutLines(resolveCell(cell), inner[column], measure));
  const { space } = sheet.scale.page;
  const headerHeight = Math.max(SHEET.headerHeight * space, ...headings.map((lines) => textHeight(lines) + 4 * space));
  const gap = SHEET.titleGap * space;
  return {
    title,
    stamp,
    stampWidth,
    titleHeight,
    headings,
    headerHeight,
    gap,
    height: titleHeight + SHEET.titleRule + gap + headerHeight + RULE,
  };
}

export type LaidBoxRow =
  | { kind: "wide"; lines: LaidLine[]; height: number }
  | { kind: "entry"; subject: LaidLine[]; venue: LaidLine[]; height: number }
  | { kind: "notes"; cells: LaidLine[][]; widths: number[]; height: number };

export interface LaidBox {
  rows: LaidBoxRow[];
  /** The white space above the box. */
  gap: number;
  /** The space inside the box above its first row. */
  top: number;
  height: number;
}

/** Where the text in the box starts, clear of the bar down its left side. */
export const BOX_INSET = SHEET.boxBar + 8;
/** The width of the text in the box. */
export const BOX_TEXT = TOTAL - BOX_INSET - 8;

/**
 * How wide each of two footer notes side by side is. When both fit on one line they do, the second
 * one against the right edge; otherwise a short one keeps its width and the other wraps in what is
 * left, and two long ones get half each.
 */
export function noteWidths(cells: SheetCell[], measure: Measure): number[] {
  if (cells.length < 2) return [BOX_TEXT];
  const room = BOX_TEXT - SHEET.noteGap;
  const [left, right] = cells.map((cell) => Math.max(0, ...layoutLines(resolveCell(cell), Infinity, measure).map((line) => line.width)));
  if (left + right <= room || right <= room / 2) return [room - right, right];
  if (left <= room / 2) return [left, room - left];
  return [room / 2, room / 2];
}

export function layoutBox(box: EngagementSheet["box"], space: number, measure: Measure): LaidBox | null {
  if (!box) return null;
  const [date, subject] = SHEET.columns;
  const venueWidth = innerWidths()[2];
  const rows = box.rows.map((row): LaidBoxRow => {
    if (row.kind === "wide") {
      const lines = layoutLines(resolveCell(row.cell), BOX_TEXT, measure);
      return { kind: "wide", lines, height: textHeight(lines) + 2 * space };
    }
    if (row.kind === "notes") {
      const widths = noteWidths(row.cells, measure);
      const cells = row.cells.map((cell, index) => layoutLines(resolveCell(cell), widths[index], measure));
      return { kind: "notes", cells, widths, height: Math.max(...cells.map(textHeight)) + 2 * space };
    }
    const left = layoutLines(resolveCell(row.subject), date + subject - BOX_INSET - SHEET.cellRight, measure);
    const right = layoutLines(resolveCell(row.venue), venueWidth, measure);
    return { kind: "entry", subject: left, venue: right, height: Math.max(textHeight(left), textHeight(right)) + 2 * space };
  });
  const gap = SHEET.boxGap * space;
  const top = SHEET.boxTop * space + RULE;
  const bottom = SHEET.boxBottom * space + RULE;
  return { rows, gap, top, height: gap + top + bottom + rows.reduce((sum, row) => sum + row.height, 0) };
}

export function sheetHeight(sheet: EngagementSheet, measure: Measure): number {
  return (
    layoutHead(sheet, measure).height +
    sheet.days.reduce((sum, day) => sum + layoutDay(day, measure).height, 0) +
    (layoutBox(sheet.box, sheet.scale.box.space, measure)?.height ?? 0)
  );
}

// Text never gets smaller than its full size, which reads comfortably on paper. When a busy week
// doesn't fit, the space round days and meetings gets tighter, down to this much of its usual size,
// and after that the sheet goes on to a second page.
const TIGHT = 0.4;
const STEPS = 64;
// A short sheet's text grows to fill the page, up to about 15 points where it normally has 11,
const LARGEST = 1.4;
// and then the days and meetings are given a little more room, but not so much that they look stretched:
// a short week leaves the end of the page empty.
const ROOMIEST = 2.5;
// The headings and the box under the table look wrong stretched that far.
const ROOMIEST_ENDS = 2;

const ROOM = PAGE.height - PAGE.top - PAGE.bottom - SLACK;
// A printout is laid out by the browser, which matches these sums closely, so it can come closer to the end.
const PRINT_SLACK = 12;
const PRINT_ROOM = PAGE.height - PAGE.top - PAGE.bottom - PRINT_SLACK;

/** The sheet furthest along from 0, which has to fit, towards 1 that still fits. */
function furthest(
  build: (amount: number) => EngagementSheet,
  fits: (sheet: EngagementSheet) => boolean,
  steps = STEPS
): EngagementSheet {
  const whole = build(1);
  if (fits(whole)) return whole;
  let best = build(0);
  let low = 0;
  let high = steps;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    const sheet = build(middle / steps);
    if (fits(sheet)) {
      best = sheet;
      low = middle;
    } else {
      high = middle;
    }
  }
  return best;
}

/** A sheet with room to spare takes up the page: first with larger text, then with taller days. */
function fillPage(content: SheetContent, fits: (sheet: EngagementSheet) => boolean): EngagementSheet {
  const sized = (size: number, space: number): EngagementSheet => {
    // Sizes picked by hand stay as picked, so the toolbar's number is the size on the sheet.
    const scale: Scale = { text: size, when: size, space, manual: 1 };
    const ends = { ...scale, space: Math.min(space, ROOMIEST_ENDS) };
    return assembleSheet(content, { page: ends, days: content.days.map(() => scale), box: ends });
  };
  const larger = furthest((amount) => sized(1 + amount * (LARGEST - 1), 1), fits);
  const size = larger.scale.page.text;
  // Space is not tied to half points, so it is set finely enough to leave next to nothing over.
  return furthest((amount) => sized(size, 1 + amount * (ROOMIEST - 1)), fits, STEPS * 64);
}

/** The sheet at full size with the space round days and meetings made tighter by this much, from 0 to 1. */
function tightened(content: SheetContent, amount: number): EngagementSheet {
  const scale: Scale = { ...FULL_SCALE, space: 1 - amount * (1 - TIGHT) };
  return assembleSheet(content, { page: scale, days: content.days.map(() => scale), box: scale });
}

/**
 * Keeps the text at full size. A sheet too long for one page has the space round its days and
 * meetings made only as tight as it needs, and one that is still too long goes on to a second page,
 * at the tightest spacing. Only with `fill`, which is for printing from the browser, a sheet with
 * room to spare is also enlarged to take up the page.
 */
export function fitSheet(content: SheetContent, measure: Measure, { fill = false }: { fill?: boolean } = {}): EngagementSheet {
  const fits = (sheet: EngagementSheet) => sheetHeight(sheet, measure) <= ROOM;
  const full = assembleSheet(content);
  if (fits(full)) {
    if (!fill || (content.days.length === 0 && !full.box)) return full;
    return fillPage(content, (sheet) => sheetHeight(sheet, measure) <= PRINT_ROOM);
  }
  const tightest = tightened(content, 1);
  if (!fits(tightest)) return tightest;
  let best = tightest;
  let low = 0;
  let high = STEPS;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    const sheet = tightened(content, middle / STEPS);
    if (fits(sheet)) {
      best = sheet;
      high = middle;
    } else {
      low = middle;
    }
  }
  return best;
}

/** True when the sheet runs on to a second page. */
export const isOverfull = (sheet: EngagementSheet, measure: Measure): boolean => sheetHeight(sheet, measure) > ROOM + SLACK;

/** True when the space round the days had to be made tighter to keep the sheet on one page. */
export const isShrunk = (sheet: EngagementSheet): boolean =>
  [sheet.scale.page, sheet.scale.box, ...sheet.scale.days].some((scale) => scale.space < 1);
