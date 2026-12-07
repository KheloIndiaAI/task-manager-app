import {
  assembleSheet,
  columnWidths,
  contentBox,
  contentDay,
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
  type SheetScale,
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

export interface LaidDay {
  day: SheetDay;
  rows: { when: LaidLine[]; subject: LaidLine[]; venue: LaidLine[]; height: number }[];
  top: number;
  height: number;
}

export function layoutDay(day: SheetDay, measure: Measure): LaidDay {
  const columns = columnWidths(day.scale.when);
  const innerWidth = (column: number) => columns[column] - SHEET.cellLeft - SHEET.cellRight;
  const rows = day.lines.map((line) => {
    const when = layoutLines(whenRuns(line), innerWidth(0), measure);
    const subject = layoutLines(line.subject ? resolveCell(line.subject) : [], innerWidth(1), measure);
    const venue = layoutLines(
      line.venue?.cell ? resolveCell(line.venue.cell) : [],
      columns[2] - SHEET.venueSide * 2,
      measure
    );
    const height = line.gap ? line.gap.fit * LINE_HEIGHT : Math.max(textHeight(when), textHeight(subject));
    return { when, subject, venue, height };
  });
  day.lines.forEach((line, index) => {
    if (!line.venue) return;
    const covered = rows.slice(index, index + line.venue.span);
    const missing = textHeight(rows[index].venue) - covered.reduce((sum, row) => sum + row.height, 0);
    if (missing > 0) covered[covered.length - 1].height += missing;
  });
  const top = SHEET.cellTop * day.scale.space + RULE;
  const bottom = SHEET.cellBottom * day.scale.space;
  return { day, rows, top, height: top + bottom + rows.reduce((sum, row) => sum + row.height, 0) };
}

export interface LaidHead {
  title: LaidLine[];
  headings: LaidLine[][];
  /** From the top of the page to the first day. */
  height: number;
  headerHeight: number;
  gap: number;
}

export function layoutHead(sheet: EngagementSheet, measure: Measure): LaidHead {
  const total = SHEET.columns.reduce((sum, column) => sum + column, 0);
  const title = layoutLines(resolveCell(sheet.title), total, measure);
  const columns = columnWidths(sheet.scale.page.when);
  const headings = sheet.headings.map((cell, column) => layoutLines(resolveCell(cell), columns[column], measure));
  const { space } = sheet.scale.page;
  const headerHeight = Math.max(SHEET.headerHeight * space, ...headings.map((lines) => textHeight(lines) + 2));
  const gap = SHEET.titleGap * space;
  return { title, headings, headerHeight, gap, height: textHeight(title) + gap + headerHeight + RULE };
}

export type LaidBoxRow =
  | { kind: "wide"; lines: LaidLine[]; height: number }
  | { kind: "entry"; subject: LaidLine[]; venue: LaidLine[]; height: number }
  | { kind: "notes"; cells: LaidLine[][]; widths: number[]; height: number };

export interface LaidBox {
  rows: LaidBoxRow[];
  top: number;
  height: number;
}

/** The width of the text in the grey box. */
export const BOX_TEXT = SHEET.columns.reduce((sum, column) => sum + column, 0) - SHEET.cellLeft - SHEET.cellRight;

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
  const [date, subject, venue] = SHEET.columns;
  const side = SHEET.cellLeft + SHEET.cellRight;
  const rows = box.rows.map((row): LaidBoxRow => {
    if (row.kind === "wide") {
      const lines = layoutLines(resolveCell(row.cell), BOX_TEXT, measure);
      return { kind: "wide", lines, height: textHeight(lines) };
    }
    if (row.kind === "notes") {
      const widths = noteWidths(row.cells, measure);
      const cells = row.cells.map((cell, index) => layoutLines(resolveCell(cell), widths[index], measure));
      return { kind: "notes", cells, widths, height: Math.max(...cells.map(textHeight)) };
    }
    const left = layoutLines(resolveCell(row.subject), date + subject - side, measure);
    const right = layoutLines(resolveCell(row.venue), venue - SHEET.venueSide * 2, measure);
    return { kind: "entry", subject: left, venue: right, height: Math.max(textHeight(left), textHeight(right)) };
  });
  const top = SHEET.boxTop * space + RULE;
  const bottom = SHEET.boxBottom * space;
  return { rows, top, height: top + bottom + rows.reduce((sum, row) => sum + row.height, 0) };
}

export function sheetHeight(sheet: EngagementSheet, measure: Measure): number {
  return (
    layoutHead(sheet, measure).height +
    sheet.days.reduce((sum, day) => sum + layoutDay(day, measure).height, 0) +
    (layoutBox(sheet.box, sheet.scale.box.space, measure)?.height ?? 0)
  );
}

// 8 points where the sheet normally has 11: about as small as still reads comfortably on paper.
const SMALL = 8 / SHEET.entrySize;
// What is left of that on a page so full that nothing else helps.
const TINY = 0.5;
const TIGHT = 0.5;
// Enough for a long sheet's text to be made smaller one day at a time.
const STEPS = 64;
// A short sheet's text grows to fill the page, up to about 15 points where it normally has 11,
const LARGEST = 1.4;
// and then the days are given the rest as space around them: enough for a single day to reach the end.
const ROOMIEST = 90;
// The headings and the grey box under the table look wrong stretched that far.
const ROOMIEST_ENDS = 2;

/**
 * What to give up, in order, until everything fits. Each stage goes from 0 (the end of the stage
 * before it) to 1:
 * 1. the text from the bottom of the page up: first the box under the table, then the last day, then
 *    the one above it, each down to SMALL before the next one starts, only as far up as needed;
 * 2. the space around every day;
 * 3. everything alike, along with sizes picked by hand.
 */
function stages(days: number): ((amount: number) => SheetScale)[] {
  // The days are slots 0 to days - 1 from the top, and the box is the last one.
  const slots = days + 1;
  const shrunk = (slot: number, amount: number) => Math.min(1, Math.max(0, amount * slots - (slots - 1 - slot)));
  const at = (size: number, space: number): Scale => ({ text: size, when: size, space, manual: 1 });
  const sweep = (amount: number, space: number): SheetScale => ({
    page: { ...FULL_SCALE, space },
    days: Array.from({ length: days }, (_, index) => at(1 - shrunk(index, amount) * (1 - SMALL), space)),
    box: at(1 - shrunk(days, amount) * (1 - SMALL), space),
  });
  return [
    (amount) => sweep(amount, 1),
    (amount) => sweep(1, 1 - amount * (1 - TIGHT)),
    (amount) => {
      const rest = 1 - amount * (1 - TINY);
      const scale = { text: SMALL * rest, when: SMALL * rest, space: TIGHT * rest, manual: rest };
      return { page: scale, days: Array.from({ length: days }, () => scale), box: scale };
    },
  ];
}

const ROOM = PAGE.height - PAGE.top - PAGE.bottom - SLACK;
// A printout is laid out by the browser, which matches these sums closely, so it can come closer to the end.
const PRINT_SLACK = 12;
const PRINT_ROOM = PAGE.height - PAGE.top - PAGE.bottom - PRINT_SLACK;
const HALF_POINT = 0.5 / SHEET.entrySize;

/**
 * Text gets much shorter at the size where it stops wrapping, which can leave room over. That goes
 * back half a point at a time, to the nearest dates first, and what is left then goes between the days.
 */
function fillSpareRoom(sheet: EngagementSheet, measure: Measure): EngagementSheet {
  const { content } = sheet;
  // The days from the top, then the box under them.
  const scales = [...sheet.scale.days, sheet.scale.box];
  const box = scales.length - 1;
  const heightOf = (index: number, scale: Scale) =>
    index === box
      ? (layoutBox(contentBox(content, scale), scale.space, measure)?.height ?? 0)
      : layoutDay(contentDay(content, index, scale), measure).height;
  const heights = scales.map((scale, index) => heightOf(index, scale));
  let spare = ROOM - sheetHeight(sheet, measure);
  for (let grew = true; grew; ) {
    grew = false;
    for (const [index, scale] of scales.entries()) {
      const text = Math.min(1, scale.text + HALF_POINT);
      if (scale.text >= 1 || (index > 0 && text > scales[index - 1].text + 0.001)) continue;
      const larger = { ...scale, text, when: Math.max(scale.when, text), manual: Math.max(scale.manual, Math.min(1, text / SMALL)) };
      const height = heightOf(index, larger);
      if (height - heights[index] > spare) continue;
      spare -= height - heights[index];
      heights[index] = height;
      scales[index] = larger;
      grew = true;
    }
  }
  const days = scales.slice(0, box);
  const full = SHEET.titleGap + SHEET.headerHeight + SHEET.boxTop + SHEET.boxBottom + days.length * (SHEET.cellTop + SHEET.cellBottom);
  const space = Math.min(1, sheet.scale.page.space + spare / full);
  return assembleSheet(content, {
    page: { ...sheet.scale.page, space },
    days: days.map((scale) => ({ ...scale, space })),
    box: { ...scales[box], space },
  });
}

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

/**
 * Keeps the text as large as it can be with the whole sheet on one page. Only with `fill`, which is
 * for printing from the browser, a sheet with room to spare is also enlarged to take up the page.
 */
export function fitSheet(content: SheetContent, measure: Measure, { fill = false }: { fill?: boolean } = {}): EngagementSheet {
  const fits = (sheet: EngagementSheet) => sheetHeight(sheet, measure) <= ROOM;
  const full = assembleSheet(content);
  if (fits(full)) {
    if (!fill || (content.days.length === 0 && !full.box)) return full;
    return fillPage(content, (sheet) => sheetHeight(sheet, measure) <= PRINT_ROOM);
  }

  const all = stages(content.days.length);
  for (const stage of all) {
    let best = assembleSheet(content, stage(1));
    if (!fits(best)) continue;
    let low = 0;
    let high = STEPS;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      const sheet = assembleSheet(content, stage(middle / STEPS));
      if (fits(sheet)) {
        best = sheet;
        high = middle;
      } else {
        low = middle;
      }
    }
    return fillSpareRoom(best, measure);
  }
  return assembleSheet(content, all[all.length - 1](1));
}

export const isOverfull = (sheet: EngagementSheet, measure: Measure): boolean => sheetHeight(sheet, measure) > ROOM + SLACK;

/** True when some text had to be made smaller than the sheet's normal size. */
export const isShrunk = (sheet: EngagementSheet): boolean =>
  [sheet.scale.page, sheet.scale.box, ...sheet.scale.days].some((scale) => scale.text < 1 || scale.when < 1);
