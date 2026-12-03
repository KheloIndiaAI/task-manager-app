import { formatDay, weekdayIndex } from "./dates";
import { compareEngagements, isPast } from "./engagement-logic";
import type { Engagement, EngagementTone } from "./types";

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
  headerHeight: 21,
} as const;

export const SHEET_COLOR = {
  header: "#2f5496",
  date: "#1c4587",
  time: "#660000",
  venue: "#20124d",
  remark: "#000000",
  columnLine: "#8c8c8c",
  rowLine: "#404040",
  venueLine: "#000000",
  weekend: "#fce5cd",
  shaded: "#f3f3f3",
  plain: "#ffffff",
} as const;

const SUBJECT_COLOR: Record<EngagementTone, string> = {
  normal: "#2f5496",
  flag: "#ff0000",
  travel: "#ff0000",
  social: "#85200c",
};

export const UNSCHEDULED_HEADING = "Meetings to be scheduled";

export interface SheetRun {
  text: string;
  color: string;
}

export interface SheetLine {
  /** Set on the first line of the day only. */
  date: string | null;
  time: string | null;
  /** Null on a date that stands on a line of its own. */
  entry: Engagement | null;
  /** Null when the venue above covers this line too. */
  venue: { text: string; span: number } | null;
}

export interface SheetDay {
  date: string;
  fill: string;
  lines: SheetLine[];
}

export interface EngagementSheet {
  days: SheetDay[];
  unscheduled: Engagement[];
}

export function formatSheetDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${day}.${month}.${year} (${formatDay(iso, { weekday: "short" })})`;
}

/** A time that shares the date's line is set smaller so that both fit. */
export function whenSize(line: Pick<SheetLine, "date" | "time">): number {
  return line.date && line.time ? SHEET.smallSize : SHEET.entrySize;
}

/** Remarks on who attends, such as "(Director Sir Will Attend)", are set in black. */
export function subjectRuns(entry: Pick<Engagement, "subject" | "tone">): SheetRun[] {
  return entry.subject
    .split(/(\([^()]*\battend[^()]*\))/i)
    .filter(Boolean)
    .map((text) => ({
      text,
      color: /^\([^()]*\battend[^()]*\)$/i.test(text) ? SHEET_COLOR.remark : SUBJECT_COLOR[entry.tone],
    }));
}

export function unscheduledText(entry: Pick<Engagement, "subject" | "venue">): string {
  return entry.venue ? `${entry.subject} - ${entry.venue}` : entry.subject;
}

function dayFill(iso: string): string {
  const weekday = weekdayIndex(iso);
  if (weekday === 0 || weekday === 6) return SHEET_COLOR.weekend;
  return weekday === 5 ? SHEET_COLOR.shaded : SHEET_COLOR.plain;
}

export function buildDay(date: string, entries: Engagement[]): SheetDay {
  const [first] = entries;
  // "08.12.2026 (Tue) 9 AM" fits on one line; "05:00 PM" doesn't.
  const startsOnDateLine = !first.time || (entries.length === 1 && first.time.length <= 4);
  const lines: SheetLine[] = entries.map((entry) => ({ date: null, time: entry.time, entry, venue: null }));
  if (!startsOnDateLine) lines.unshift({ date: null, time: null, entry: null, venue: null });
  lines[0].date = formatSheetDate(date);

  if (entries.every((entry) => entry.venue === first.venue)) {
    lines[0].venue = { text: first.venue, span: lines.length };
  } else {
    let open: { text: string; span: number } | null = null;
    for (const line of lines) {
      const text = line.entry?.venue ?? "";
      if (open && text && open.text === text) open.span += 1;
      else open = line.venue = { text, span: 1 };
    }
  }
  return { date, fill: dayFill(date), lines };
}

export function buildDays(entries: Engagement[]): SheetDay[] {
  const byDate = new Map<string, Engagement[]>();
  for (const entry of entries) {
    if (entry.date) byDate.set(entry.date, [...(byDate.get(entry.date) ?? []), entry]);
  }
  return [...byDate].map(([date, list]) => buildDay(date, list));
}

/** What the sheet shows right now: entries whose time has passed are left out. */
export function buildSheet(engagements: Engagement[], today: string, minutesNow: number): EngagementSheet {
  const current = engagements.filter((entry) => !isPast(entry, today, minutesNow)).sort(compareEngagements);
  return { days: buildDays(current), unscheduled: current.filter((entry) => !entry.date) };
}
