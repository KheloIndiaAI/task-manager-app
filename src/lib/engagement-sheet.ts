import { formatDay, isRealDate, weekdayIndex } from "./dates";
import { compareEngagements, isPast } from "./engagement-logic";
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
} as const;

export const SHEET_COLOR = {
  header: "#2f5496",
  heading: "#ffffff",
  date: "#1c4587",
  time: "#660000",
  venue: "#20124d",
  remark: "#000000",
  boxVenue: "#1155cc",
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
  /** The title, the headings and the box at the bottom. */
  page: Scale;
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
}

export interface SheetDay {
  date: string;
  fill: string;
  entries: Engagement[];
  lines: SheetLine[];
  scale: Scale;
}

export interface SheetContent {
  days: { date: string; entries: Engagement[] }[];
  unscheduled: Engagement[];
  format: SheetFormat;
}

export interface EngagementSheet {
  title: SheetCell;
  headings: SheetCell[];
  days: SheetDay[];
  /** Null when every entry has a date. */
  box: { heading: SheetCell; rows: { id: string; subject: SheetCell; venue: SheetCell }[] } | null;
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

export const SHEET_DATE = /(\d{1,2})[./-](\d{1,2})[./-](\d{4})/;

/** The date written in a label such as "08.12.2026 (Tue)", or null when there is none. */
export function readSheetDate(text: string): string | null {
  const [, day, month, year] = text.match(SHEET_DATE) ?? [];
  const iso = `${year}-${month?.padStart(2, "0")}-${day?.padStart(2, "0")}`;
  return isRealDate(iso) ? iso : null;
}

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

function dayFill(iso: string): string {
  const weekday = weekdayIndex(iso);
  if (weekday === 0 || weekday === 6) return SHEET_COLOR.weekend;
  return weekday === 5 ? SHEET_COLOR.shaded : SHEET_COLOR.plain;
}

export function buildDay(
  date: string,
  entries: Engagement[],
  format: SheetFormat = EMPTY_FORMAT,
  scale: Scale = FULL_SCALE
): SheetDay {
  const [first] = entries;
  const key = `day:${date}`;
  const saved = format.cells[key];
  const label = saved && readSheetDate(plainText(saved)) === date ? saved : richText(formatSheetDate(date));

  // "08.12.2026 (Tue) 9 AM" fits on one line, set smaller; "05:00 PM" doesn't.
  const firstTime = fieldText(first, "time");
  const shared =
    entries.length === 1 && label.length === 1 && firstTime.length === 1 && Boolean(first.time) && first.time!.length <= 4;
  const size = shared ? SHEET.smallSize : SHEET.entrySize;

  const lines: SheetLine[] = entries.map((entry) => ({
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
  }));
  if (!first.time) lines[0].time = null;
  else if (!shared) lines.unshift({ id: "date", date: null, time: null, subject: null, venue: null });
  lines[0].date = { key, label: "Date", text: label, base: base(SHEET_COLOR.date, size, scale.when, scale.manual) };

  const venue = (list: Engagement[]) => venueCell(list, SHEET_COLOR.venue, scale, "center");
  if (first.venue && entries.every((entry) => entry.venue === first.venue)) {
    lines[0].venue = { cell: venue(entries), span: lines.length };
  } else {
    const offset = lines.length - entries.length;
    if (offset > 0) lines[0].venue = { cell: null, span: 1 };
    for (let from = 0; from < entries.length; ) {
      let to = from + 1;
      while (entries[from].venue && entries[to]?.venue === entries[from].venue) to++;
      lines[offset + from].venue = { cell: venue(entries.slice(from, to)), span: to - from };
      from = to;
    }
  }
  return { date, fill: format.fills[date] ?? dayFill(date), entries, lines, scale };
}

export function groupByDate(entries: Engagement[]): SheetContent["days"] {
  const byDate = new Map<string, Engagement[]>();
  for (const entry of entries) {
    if (entry.date) byDate.set(entry.date, [...(byDate.get(entry.date) ?? []), entry]);
  }
  return [...byDate].map(([date, list]) => ({ date, entries: list }));
}

/** What the sheet shows right now: entries whose time has passed are left out. */
export function sheetContent(
  engagements: Engagement[],
  format: SheetFormat,
  today: string,
  minutesNow: number
): SheetContent {
  const current = engagements.filter((entry) => !isPast(entry, today, minutesNow)).sort(compareEngagements);
  return { days: groupByDate(current), unscheduled: current.filter((entry) => !entry.date), format };
}

export function assembleSheet(content: SheetContent, scale?: SheetScale): EngagementSheet {
  const { days, unscheduled, format } = content;
  const { page, days: dayScales } = scale ?? { page: FULL_SCALE, days: days.map(() => FULL_SCALE) };
  const fixed = (key: string, label: string, text: string, color: string, size: number, align: Alignment): SheetCell => ({
    key,
    label,
    text: format.cells[key] ?? richText(text),
    base: base(color, size, page.when, page.manual, align),
  });
  return {
    title: fixed("title", "Title", SHEET_TITLE, SHEET_COLOR.header, SHEET.headingSize, "center"),
    headings: SHEET.headings.map((heading, column) =>
      fixed(`heading:${column}`, "Column heading", heading, SHEET_COLOR.heading, SHEET.headingSize, "center")
    ),
    days: days.map((day, index) => buildDay(day.date, day.entries, format, dayScales[index])),
    box:
      unscheduled.length === 0
        ? null
        : {
            heading: fixed("unscheduled", "Heading", UNSCHEDULED_HEADING, SHEET_COLOR.remark, SHEET.entrySize, "left"),
            rows: unscheduled.map((entry) => ({
              id: entry.id,
              subject: subjectCell(entry, SHEET.smallSize, page),
              venue: venueCell([entry], SHEET_COLOR.boxVenue, page, "left"),
            })),
          },
    content,
    scale: { page, days: dayScales },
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
