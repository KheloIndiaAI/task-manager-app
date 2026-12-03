import {
  assembleSheet,
  buildDay,
  FULL_SCALE,
  resolveCell,
  SHEET,
  whenRuns,
  type EngagementSheet,
  type ResolvedRun,
  type Scale,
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

const innerWidth = (column: number) => SHEET.columns[column] - SHEET.cellLeft - SHEET.cellRight;

export function layoutDay(day: SheetDay, measure: Measure): LaidDay {
  const rows = day.lines.map((line) => {
    const when = layoutLines(whenRuns(line), innerWidth(0), measure);
    const subject = layoutLines(line.subject ? resolveCell(line.subject) : [], innerWidth(1), measure);
    const venue = layoutLines(
      line.venue?.cell ? resolveCell(line.venue.cell) : [],
      SHEET.columns[2] - SHEET.venueSide * 2,
      measure
    );
    return { when, subject, venue, height: Math.max(textHeight(when), textHeight(subject)) };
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
  const headings = sheet.headings.map((cell, column) => layoutLines(resolveCell(cell), SHEET.columns[column], measure));
  const { space } = sheet.scale.page;
  const headerHeight = Math.max(SHEET.headerHeight * space, ...headings.map((lines) => textHeight(lines) + 2));
  const gap = SHEET.titleGap * space;
  return { title, headings, headerHeight, gap, height: textHeight(title) + gap + headerHeight + RULE };
}

export interface LaidBox {
  heading: LaidLine[];
  rows: { subject: LaidLine[]; venue: LaidLine[]; height: number }[];
  top: number;
  height: number;
}

export function layoutBox(sheet: EngagementSheet, measure: Measure): LaidBox | null {
  if (!sheet.box) return null;
  const [date, subject, venue] = SHEET.columns;
  const side = SHEET.cellLeft + SHEET.cellRight;
  const heading = layoutLines(resolveCell(sheet.box.heading), date + subject + venue - side, measure);
  const rows = sheet.box.rows.map((row) => {
    const left = layoutLines(resolveCell(row.subject), date + subject - side, measure);
    const right = layoutLines(resolveCell(row.venue), venue - SHEET.venueSide * 2, measure);
    return { subject: left, venue: right, height: Math.max(textHeight(left), textHeight(right)) };
  });
  const top = SHEET.boxTop * sheet.scale.page.space + RULE;
  const bottom = SHEET.boxBottom * sheet.scale.page.space;
  return {
    heading,
    rows,
    top,
    height: top + bottom + textHeight(heading) + rows.reduce((sum, row) => sum + row.height, 0),
  };
}

export function sheetHeight(sheet: EngagementSheet, measure: Measure): number {
  return (
    layoutHead(sheet, measure).height +
    sheet.days.reduce((sum, day) => sum + layoutDay(day, measure).height, 0) +
    (layoutBox(sheet, measure)?.height ?? 0)
  );
}

// 8 points where the sheet normally has 11: about as small as still reads comfortably on paper.
const SMALL = 8 / SHEET.entrySize;
// What is left of that on a page so full that nothing else helps.
const TINY = 0.5;
const TIGHT = 0.5;
const STEPS = 16;

/**
 * What to give up, in order, until everything fits. Each stage goes from 0 (the end of the stage
 * before it) to 1:
 * 1. the subjects and venues of later dates, the furthest ones most;
 * 2. their dates and times, and the space around every day;
 * 3. the nearer dates, until all are as small as the furthest;
 * 4. everything alike, along with sizes picked by hand.
 */
function stages(days: number): ((amount: number) => SheetScale)[] {
  const distance = (index: number) => (days > 1 ? Math.max(0, (index / (days - 1) - 0.2) / 0.8) : 0);
  const far = (index: number, amount: number) => 1 - amount * (1 - SMALL) * distance(index);
  const build = (day: (index: number) => Scale, page: Scale): SheetScale => ({
    page,
    days: Array.from({ length: days }, (_, index) => day(index)),
  });
  return [
    (amount) => build((index) => ({ ...FULL_SCALE, text: far(index, amount) }), FULL_SCALE),
    (amount) => {
      const space = 1 - amount * (1 - TIGHT);
      return build((index) => ({ ...FULL_SCALE, text: far(index, 1), when: far(index, amount), space }), {
        ...FULL_SCALE,
        space,
      });
    },
    (amount) => {
      const near = 1 - amount * (1 - SMALL);
      const at = (size: number): Scale => ({ text: size, when: size, space: TIGHT, manual: 1 });
      return build((index) => at(Math.min(near, far(index, 1))), at(near));
    },
    (amount) => {
      const rest = 1 - amount * (1 - TINY);
      const scale = { text: SMALL * rest, when: SMALL * rest, space: TIGHT * rest, manual: rest };
      return build(() => scale, scale);
    },
  ];
}

const ROOM = PAGE.height - PAGE.top - PAGE.bottom - SLACK;
const HALF_POINT = 0.5 / SHEET.entrySize;

/**
 * Text gets much shorter at the size where it stops wrapping, which can leave room over. That goes
 * back half a point at a time, to the nearest dates first, and what is left then goes between the days.
 */
function fillSpareRoom(sheet: EngagementSheet, measure: Measure): EngagementSheet {
  const { content } = sheet;
  const scales = [...sheet.scale.days];
  const heightOf = (index: number, scale: Scale) => {
    const { date, entries } = content.days[index];
    return layoutDay(buildDay(date, entries, content.format, scale), measure).height;
  };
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
  const full = SHEET.titleGap + SHEET.headerHeight + SHEET.boxTop + SHEET.boxBottom + scales.length * (SHEET.cellTop + SHEET.cellBottom);
  const space = Math.min(1, sheet.scale.page.space + spare / full);
  return assembleSheet(content, {
    page: { ...sheet.scale.page, space },
    days: scales.map((scale) => ({ ...scale, space })),
  });
}

/** Keeps the text as large as it can be with the whole sheet on one page. */
export function fitSheet(content: SheetContent, measure: Measure): EngagementSheet {
  const fits = (sheet: EngagementSheet) => sheetHeight(sheet, measure) <= ROOM;
  const full = assembleSheet(content);
  if (fits(full)) return full;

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
  [sheet.scale.page, ...sheet.scale.days].some((scale) => scale.text < 1 || scale.when < 1);
