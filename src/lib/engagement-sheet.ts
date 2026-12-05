import { formatDay, isRealDate, weekdayIndex } from "./dates";
import { compareEngagements, dayKey, isPast, withoutDuplicates } from "./engagement-logic";
import { lineText, plainText, richText, squeeze, tidy, type Alignment, type RichRun, type RichText, type SheetFont } from "./rich-text";
import type { Engagement, EngagementFormat, EngagementTone, SheetFormat } from "./types";

/** Measured from the office's own schedule document, in points on an A4 page. */
export const SHEET = {
  columns: [108, 306, 100],
  headings: ["DATE/TIME", "SUBJECT", "VENUE"],
  entrySize: 11,
  smallSize: 10,
  headingSize: 8,
  cellLeft: 5,
  cellRight: 1,
  cellTop: 5,
  cellBottom: 3.5,
  venueSide: 1.5,
  headerHeight: 21,
  titleGap: 8,
  boxTop: 5,
  boxBottom: 3.5,
  /** Between two footer notes set side by side. */
  noteGap: 12,
} as const;

/**
 * The date, subject and venue columns. When the text is made larger to fill the page, the date column
 * widens with it, out of the subject column, so that dates and times stay on one line.
 */
export function columnWidths(when = 1): [number, number, number] {
  const [date, subject, venue] = SHEET.columns;
  const wider = date * Math.max(1, when);
  return [wider, subject + date - wider, venue];
}

export const SHEET_COLOR = {
  header: "#2f5496",
  heading: "#ffffff",
  date: "#1c4587",
  time: "#660000",
  venue: "#20124d",
  remark: "#000000",
  boxVenue: "#1155cc",
  note: "#2f5496",
  columnLine: "#8c8c8c",
  rowLine: "#404040",
  venueLine: "#000000",
  weekend: "#fce5cd",
  shaded: "#f3f3f3",
  box: "#cccccc",
  plain: "#ffffff",
} as const;

const SUBJECT_COLOR: Record<EngagementTone, string> = {
  normal: "#2f5496",
  flag: "#ff0000",
  travel: "#ff0000",
  social: "#85200c",
};

export const SHEET_TITLE = "ENGAGEMENT";
export const UNSCHEDULED_HEADING = "Meetings to be scheduled";
export const EMPTY_FORMAT: SheetFormat = { cells: {}, fills: {} };

/** How much smaller things are drawn so that everything fits one page; 1 is full size. */
export interface Scale {
  /** Subjects and venues. */
  text: number;
  /** Dates and times. */
  when: number;
  /** The space above and below each day. */
  space: number;
  /** Sizes picked by hand in the editor. */
  manual: number;
}

export interface SheetScale {
  days: Scale[];
  /** The title and the headings. */
  page: Scale;
  /** The grey box at the bottom. */
  box: Scale;
}

export const FULL_SCALE: Scale = { text: 1, when: 1, space: 1, manual: 1 };

export interface CellBase {
  color: string;
  align: Alignment;
  /** In points, before the sheet is fitted to one page. */
  size: number;
  /** In points, as printed. */
  fit: number;
  manual: number;
}

export interface SheetCell {
  /** "subject:<id>", "time:<id>", "venue:<id>+<id>", or a key of SheetFormat.cells. */
  key: string;
  label: string;
  text: RichText;
  base: CellBase;
}

export interface SheetLine {
  id: string;
  /** Set on the first line of the day only. */
  date: SheetCell | null;
  time: SheetCell | null;
  /** Null on a date that stands on a line of its own. */
  subject: SheetCell | null;
  /** Null when the venue above covers this line too. */
  venue: { cell: SheetCell | null; span: number } | null;
  /** Set on the blank line between two of today's entries, which is as tall as a line of text this size. */
  gap: CellBase | null;
}

export interface SheetDay {
  /** The date, or "first..last" for a stretch of days: what the day's label and colour are saved under. */
  key: string;
  /** The first day. */
  date: string;
  /** The last day of a stretch, such as "26 to 30 Dec", or null for a single day. */
  endDate: string | null;
  /** Today's entries have a blank line between them. */
  spaced: boolean;
  fill: string;
  entries: Engagement[];
  lines: SheetLine[];
  scale: Scale;
}

export interface SheetContent {
  days: { date: string; entries: Engagement[] }[];
  /** Entries with no date yet. */
  unscheduled: Engagement[];
  /** What was typed after the word "Footer". */
  footer: Engagement[];
  format: SheetFormat;
  /** The day whose entries are spaced out, or null on a sheet of past entries. */
  today: string | null;
}

/** A row of the grey box under the table. */
export type BoxRow =
  /** A footer line, or the heading over the entries still to be scheduled, across the whole box. */
  | { kind: "wide"; id: string; cell: SheetCell }
  /** An entry still to be scheduled: its subject, with its venue on the right. */
  | { kind: "entry"; id: string; subject: SheetCell; venue: SheetCell }
  /** Footer notes that start with a date, such as "22 Jan - Conclave", two side by side. */
  | { kind: "notes"; id: string; cells: SheetCell[] };

export interface EngagementSheet {
  title: SheetCell;
  headings: SheetCell[];
  days: SheetDay[];
  /** Null when there is nothing to put under the table. */
  box: { rows: BoxRow[] } | null;
  content: SheetContent;
  scale: SheetScale;
}

export interface ResolvedRun {
  text: string;
  color: string;
  highlight: string | null;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  font: SheetFont;
  size: number;
}

/** Word counts in half points, so nothing uses a finer size. */
export const halfPoints = (size: number): number => Math.max(3, Math.floor(size * 2 + 0.001) / 2);

export const fittedSize = (run: { size?: number }, base: CellBase): number =>
  run.size ? halfPoints(run.size * base.manual) : base.fit;

/** The sheet is bold throughout unless someone turned that off. */
export function resolveRun(run: RichRun, base: CellBase): ResolvedRun {
  return {
    text: run.text,
    color: run.color ?? base.color,
    highlight: run.highlight ?? null,
    bold: run.bold ?? true,
    italic: run.italic ?? false,
    underline: run.underline ?? false,
    font: run.font ?? "Calibri",
    size: fittedSize(run, base),
  };
}

export function formatSheetDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${day}.${month}.${year} (${formatDay(iso, { weekday: "short" })})`;
}

/** "26.12.2026 (Sat)", or "26.12.2026 (Sat) to 30.12.2026 (Wed)" for a stretch of days. */
export const dayLabel = (date: string, endDate: string | null): string =>
  endDate ? `${formatSheetDate(date)} to ${formatSheetDate(endDate)}` : formatSheetDate(date);

/** The label as the sheet shows it, where the last day of a stretch starts a line of its own. */
export const dayText = (date: string, endDate: string | null): RichText =>
  endDate ? [...richText(`${formatSheetDate(date)} to`), ...richText(formatSheetDate(endDate))] : richText(formatSheetDate(date));

export const SHEET_DATE = /(\d{1,2})[./-](\d{1,2})[./-](\d{4})/;

function sheetIso([, day, month, year]: string[]): string | null {
  const iso = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  return isRealDate(iso) ? iso : null;
}

/** The date written in a label such as "08.12.2026 (Tue)", or null when there is none. */
export function readSheetDate(text: string): string | null {
  const match = text.match(SHEET_DATE);
  return match ? sheetIso(match) : null;
}

/** Every real date written in a label, in order. */
export const readSheetDates = (text: string): string[] =>
  [...text.matchAll(new RegExp(SHEET_DATE, "g"))].map(sheetIso).filter((iso) => iso !== null);

const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?";
const DAY = "\\d{1,2}(?:st|nd|rd|th)?";
const NOTE_START = new RegExp(
  `^\\s*(?:${DAY}(?:\\s*(?:to|till|until|-|–|—|&|and)\\s*${DAY})?\\s*${MONTH}|${MONTH}\\s*${DAY}|\\d{1,2}[./-]\\d{1,2}(?:[./-]\\d{2,4})?)(?![\\p{L}\\p{N}])`,
  "iu"
);

/** A footer line that starts with its date, such as "26 to 30 Dec - Study visit", is a note: smaller, two to a row. */
export const isFooterNote = (text: string): boolean => NOTE_START.test(text);

/** Remarks on who attends, such as "(Director Sir Will Attend)", are set in black. */
export function subjectText(subject: string): RichText {
  const runs: RichRun[] = subject
    .split(/(\([^()]*\battend[^()]*\))/i)
    .map((text) => (/^\([^()]*\battend[^()]*\)$/i.test(text) ? { text, color: SHEET_COLOR.remark } : { text }));
  return tidy([{ runs }]);
}

function fieldText(entry: Engagement, field: keyof EngagementFormat): RichText {
  const value = entry[field] ?? "";
  const saved = entry.format?.[field];
  if (saved && plainText(saved) === squeeze(value)) return saved;
  return field === "subject" ? subjectText(value) : richText(value);
}

function base(color: string, size: number, scale: number, manual: number, align: Alignment = "left"): CellBase {
  return { color, size, fit: halfPoints(size * scale), manual, align };
}

const subjectCell = (entry: Engagement, size: number, scale: Scale): SheetCell => ({
  key: `subject:${entry.id}`,
  label: "Subject",
  text: fieldText(entry, "subject"),
  base: base(SUBJECT_COLOR[entry.tone], size, scale.text, scale.manual),
});

const venueCell = (entries: Engagement[], color: string, scale: Scale, align: Alignment): SheetCell => ({
  key: `venue:${entries.map((entry) => entry.id).join("+")}`,
  label: "Venue",
  text: fieldText(entries.find((entry) => entry.format?.venue) ?? entries[0], "venue"),
  base: base(color, SHEET.smallSize, scale.text, scale.manual, align),
});

const footerCell = (entry: Engagement, color: string, size: number, scale: Scale, align: Alignment): SheetCell => ({
  key: `subject:${entry.id}`,
  label: "Footer",
  text: fieldText(entry, "subject"),
  base: base(color, size, scale.text, scale.manual, align),
});

function dayFill(iso: string): string {
  const weekday = weekdayIndex(iso);
  if (weekday === 0 || weekday === 6) return SHEET_COLOR.weekend;
  return weekday === 5 ? SHEET_COLOR.shaded : SHEET_COLOR.plain;
}

export function buildDay(
  date: string,
  entries: Engagement[],
  format: SheetFormat = EMPTY_FORMAT,
  scale: Scale = FULL_SCALE,
  spaced = false
): SheetDay {
  const [first] = entries;
  const endDate = first.endDate ?? null;
  const key = dayKey(date, endDate);
  const saved = format.cells[`day:${key}`];
  const written = saved ? readSheetDates(plainText(saved)) : [];
  const label = saved && written[0] === date && (!endDate || written[1] === endDate) ? saved : dayText(date, endDate);

  // "08.12.2026 (Tue) 9 AM" fits on one line, set smaller; "05:00 PM" doesn't.
  const firstTime = fieldText(first, "time");
  const shared =
    !endDate && entries.length === 1 && label.length === 1 && firstTime.length === 1 && Boolean(first.time) && first.time!.length <= 4;
  const size = shared ? SHEET.smallSize : SHEET.entrySize;

  const gap = spaced ? base(SUBJECT_COLOR.normal, SHEET.entrySize, scale.text, scale.manual) : null;
  const lines: SheetLine[] = [];
  // The line each entry is on.
  const at: number[] = [];
  entries.forEach((entry, index) => {
    if (gap && index > 0) lines.push({ id: `gap:${entry.id}`, date: null, time: null, subject: null, venue: null, gap });
    at.push(lines.length);
    lines.push({
      id: entry.id,
      date: null,
      time: {
        key: `time:${entry.id}`,
        label: "Time",
        text: fieldText(entry, "time"),
        base: base(SHEET_COLOR.time, size, scale.when, scale.manual),
      },
      subject: subjectCell(entry, SHEET.entrySize, scale),
      venue: null,
      gap: null,
    });
  });
  if (!first.time) lines[0].time = null;
  else if (!shared) {
    lines.unshift({ id: "date", date: null, time: null, subject: null, venue: null, gap: null });
    at.forEach((line, index) => (at[index] = line + 1));
  }
  lines[0].date = { key: `day:${key}`, label: "Date", text: label, base: base(SHEET_COLOR.date, size, scale.when, scale.manual) };

  const venue = (list: Engagement[]) => venueCell(list, SHEET_COLOR.venue, scale, "center");
  if (first.venue && entries.every((entry) => entry.venue === first.venue)) {
    lines[0].venue = { cell: venue(entries), span: lines.length };
  } else {
    for (let from = 0; from < entries.length; ) {
      let to = from + 1;
      while (entries[from].venue && entries[to]?.venue === entries[from].venue) to++;
      lines[at[from]].venue = { cell: venue(entries.slice(from, to)), span: at[to - 1] - at[from] + 1 };
      from = to;
    }
    // The date's own line, and a blank line between two venues, get an empty cell of their own.
    let covered = 0;
    lines.forEach((line, index) => {
      if (!line.venue && index >= covered) line.venue = { cell: null, span: 1 };
      if (line.venue) covered = index + line.venue.span;
    });
  }
  return { key, date, endDate, spaced, fill: format.fills[key] ?? dayFill(date), entries, lines, scale };
}

/** Dated entries by day. A stretch of days is a day of its own, after the single day it starts on. */
export function groupByDate(entries: Engagement[]): SheetContent["days"] {
  const byDay = new Map<string, Engagement[]>();
  for (const entry of entries) {
    if (!entry.date || entry.footer) continue;
    const key = dayKey(entry.date, entry.endDate);
    byDay.set(key, [...(byDay.get(key) ?? []), entry]);
  }
  return [...byDay.values()].map((list) => ({ date: list[0].date!, entries: list }));
}

/** What the sheet shows right now: entries whose time has passed are left out, and a meeting listed twice is shown once. */
export function sheetContent(
  engagements: Engagement[],
  format: SheetFormat,
  today: string,
  minutesNow: number
): SheetContent {
  const current = withoutDuplicates(engagements.filter((entry) => !isPast(entry, today, minutesNow)).sort(compareEngagements));
  return {
    days: groupByDate(current),
    unscheduled: current.filter((entry) => !entry.date && !entry.footer),
    footer: current.filter((entry) => entry.footer),
    format,
    today,
  };
}

/** The day at this place on the sheet, at the given scale. Only today's own entries are spaced out. */
export function contentDay(content: SheetContent, index: number, scale: Scale): SheetDay {
  const { date, entries } = content.days[index];
  return buildDay(date, entries, content.format, scale, date === content.today && !entries[0].endDate);
}

const inPairs = <T>(list: T[]): T[][] =>
  Array.from({ length: Math.ceil(list.length / 2) }, (_, index) => list.slice(index * 2, index * 2 + 2));

/** Footer lines across the box, then entries still to be scheduled, then dated footer notes two to a row. */
function boxRows({ unscheduled, footer, format }: SheetContent, box: Scale): BoxRow[] {
  const heading: SheetCell = {
    key: "unscheduled",
    label: "Heading",
    text: format.cells.unscheduled ?? richText(UNSCHEDULED_HEADING),
    base: base(SHEET_COLOR.remark, SHEET.entrySize, box.text, box.manual),
  };
  const notes = footer.filter((entry) => isFooterNote(entry.subject));
  return [
    ...footer
      .filter((entry) => !isFooterNote(entry.subject))
      .map((entry): BoxRow => ({ kind: "wide", id: entry.id, cell: footerCell(entry, SHEET_COLOR.remark, SHEET.entrySize, box, "left") })),
    ...(unscheduled.length > 0 ? [{ kind: "wide", id: "unscheduled", cell: heading } as const] : []),
    ...unscheduled.map(
      (entry): BoxRow => ({
        kind: "entry",
        id: entry.id,
        subject: subjectCell(entry, SHEET.smallSize, box),
        venue: venueCell([entry], SHEET_COLOR.boxVenue, box, "left"),
      })
    ),
    ...inPairs(notes).map(
      (pair): BoxRow => ({
        kind: "notes",
        id: pair[0].id,
        cells: pair.map((entry, index) => footerCell(entry, SHEET_COLOR.note, SHEET.smallSize, box, index === 0 ? "left" : "right")),
      })
    ),
  ];
}

/** The grey box under the table at the given scale, or null when there is nothing to put in it. */
export function contentBox(content: SheetContent, scale: Scale): EngagementSheet["box"] {
  const rows = boxRows(content, scale);
  return rows.length > 0 ? { rows } : null;
}

export function assembleSheet(content: SheetContent, scale?: SheetScale): EngagementSheet {
  const { days, format } = content;
  const { page, box, days: dayScales } = scale ?? { page: FULL_SCALE, box: FULL_SCALE, days: days.map(() => FULL_SCALE) };
  const fixed = (key: string, label: string, text: string, color: string): SheetCell => ({
    key,
    label,
    text: format.cells[key] ?? richText(text),
    base: base(color, SHEET.headingSize, page.when, page.manual, "center"),
  });
  return {
    title: fixed("title", "Title", SHEET_TITLE, SHEET_COLOR.header),
    headings: SHEET.headings.map((heading, column) => fixed(`heading:${column}`, "Column heading", heading, SHEET_COLOR.heading)),
    days: days.map((_, index) => contentDay(content, index, dayScales[index])),
    box: contentBox(content, box),
    content,
    scale: { page, box, days: dayScales },
  };
}

/** The cells of a line's first column: a short time shares the line with its date. */
export function whenRuns(line: SheetLine): { align: Alignment; runs: ResolvedRun[]; emptySize: number }[] {
  const resolved = [line.date, line.time].flatMap((cell) => (cell ? [resolveCell(cell)] : []));
  if (resolved.length < 2) return resolved[0] ?? [];
  const [[date], [time]] = resolved;
  const space = { ...(date.runs.at(-1) ?? time.runs[0]), text: " ", highlight: null, underline: false };
  return [{ ...date, runs: [...date.runs, space, ...time.runs] }];
}

export function resolveCell(cell: SheetCell): { align: Alignment; runs: ResolvedRun[]; emptySize: number }[] {
  return cell.text.map((line) => ({
    align: line.align ?? cell.base.align,
    runs: lineText(line) ? line.runs.map((run) => resolveRun(run, cell.base)) : [],
    emptySize: cell.base.fit,
  }));
}
