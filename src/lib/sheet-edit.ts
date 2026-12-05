import { formatDay } from "./dates";
import { dayKey, parseTimeStart } from "./engagement-logic";
import {
  dayLabel,
  dayText,
  formatSheetDate,
  readSheetDate,
  readSheetDates,
  SHEET,
  SHEET_DATE,
  SHEET_TITLE,
  subjectText,
  UNSCHEDULED_HEADING,
  type SheetCell,
  type SheetDay,
} from "./engagement-sheet";
import { hasFormatting, lineText, plainText, richText, sameText, tidy, type RichText } from "./rich-text";
import type { EngagementFormat, NewEngagement, SheetChange, SheetFormat } from "./types";

export type EditResult = { change: SheetChange; message?: string } | { error: string };

const LIMITS: Record<string, number> = { subject: 500, time: 60, venue: 200 };

export const cellLimit = (key: string): number => LIMITS[key.split(":")[0]] ?? 200;

/** The entries a cell belongs to: none for titles and dates, several for a venue they share. */
export function cellEntries(key: string): string[] {
  const [kind, ids] = key.split(":");
  return kind in LIMITS ? ids.split("+") : [];
}

/** Null when the words alone already give this text, so the sheet's own colours keep applying to them. */
function formatFor(text: RichText, value: string, automatic: RichText): RichText | null {
  return sameText(text, automatic) || (!hasFormatting(text) && lineText(text[0]).trimEnd() === value) ? null : text;
}

function editField(key: string, text: RichText): EditResult {
  const field = key.split(":")[0] as keyof EngagementFormat;
  const value = text.length === 1 ? lineText(text[0]).trim() : plainText(text);
  if (field === "subject" && !value) return { error: "A row needs a subject. To remove the row, use Delete row." };
  const format = formatFor(text, value, field === "subject" ? subjectText(value) : richText(value));
  const patch: Partial<NewEngagement> = {
    [field]: field === "time" ? value || null : value,
    format: { [field]: value ? format : null },
  };
  return { change: { entries: cellEntries(key).map((id) => ({ id, patch })) } };
}

/** Cuts the text in two after a number of characters of one line. */
function splitText(text: RichText, at: number, offset: number): [RichText, RichText] {
  const before = { ...text[at], runs: [] as RichText[number]["runs"] };
  const after = { ...text[at], runs: [] as RichText[number]["runs"] };
  let passed = 0;
  for (const run of text[at].runs) {
    const cut = Math.max(0, Math.min(run.text.length, offset - passed));
    before.runs.push({ ...run, text: run.text.slice(0, cut) });
    after.runs.push({ ...run, text: run.text.slice(cut) });
    passed += run.text.length;
  }
  const rest = lineText(after).trim() ? [after] : [];
  return [tidy([...text.slice(0, at), before]), tidy([...rest, ...text.slice(at + 1)])];
}

const WEEKDAY = /\((?:sun|mon|tue|wed|thu|thru|fri|sat)[a-z]*\)/i;

function trimStart(text: RichText): RichText {
  const [first, ...rest] = text;
  const runs = first.runs.map((run, index) => (index === 0 ? { ...run, text: run.text.trimStart() } : run));
  return tidy([{ ...first, runs }, ...rest]);
}

/**
 * The date isn't decoration: it decides where entries go and when they drop off, so a new one moves them.
 * Two dates make a stretch of days, such as 26.12.2026 to 30.12.2026, and taking one out makes it a single day again.
 */
function editDate(day: SheetDay, text: RichText, format: SheetFormat, keys: string[]): EditResult {
  const at = text.findIndex((line) => readSheetDate(lineText(line)));
  if (at < 0) {
    return {
      error: `Keep a date here, written like ${formatSheetDate(day.date)}, or two for a stretch of days. To remove the day, delete its rows.`,
    };
  }
  const [first, second] = readSheetDates(text.slice(at).map(lineText).join(" "));
  const [date, endDate]: [string, string | null] =
    second && second !== first ? (second < first ? [second, first] : [first, second]) : [first, null];
  const [entry] = day.entries;
  let label = text;
  let time: RichText | null = null;

  // "14.12.2026 (Mon)" with "10:00 AM" typed after or under it is how a time is added to the day's first entry.
  if (!entry.time && !endDate) {
    const written = lineText(text[at]);
    const weekday = written.match(WEEKDAY);
    const end = weekday ? weekday.index! + weekday[0].length : written.match(SHEET_DATE)!.index! + written.match(SHEET_DATE)![0].length;
    const [before, after] = splitText(text, at, end);
    if (after.length > 0 && parseTimeStart(plainText(after)) !== null && plainText(after).length <= LIMITS.time) {
      label = before;
      time = trimStart(after);
    }
  }

  const moved = date !== day.date || endDate !== day.endDate;
  if (moved) {
    // Each weekday written in the label follows its own date.
    const weekdays = [date, endDate].flatMap((iso) => (iso ? [`(${formatDay(iso, { weekday: "short" })})`] : []));
    let seen = 0;
    label = label.map((line) => ({
      ...line,
      runs: line.runs.map((run) => ({
        ...run,
        text: run.text.replace(new RegExp(WEEKDAY, "gi"), (found) => weekdays[seen++] ?? found),
      })),
    }));
  }
  const key = dayKey(date, endDate);
  // The same words with no formatting of their own are the usual label, however the lines were broken.
  const usual = sameText(label, dayText(date, endDate)) || (!hasFormatting(label) && plainText(label) === dayLabel(date, endDate));
  const saved = usual ? null : label;

  const entries = day.entries.map((item) => {
    const patch: Partial<NewEngagement> = {
      ...(date !== day.date && { date }),
      ...(endDate !== day.endDate && { endDate }),
    };
    if (time && item === entry) {
      const value = plainText(time);
      patch.time = value;
      patch.format = { time: formatFor(time, value, richText(value)) };
    }
    return { id: item.id, patch };
  });
  const change: SheetChange = { entries: entries.filter(({ patch }) => Object.keys(patch).length > 0) };
  if (!moved) return { change: { ...change, sheet: { cells: { [`day:${key}`]: saved } } } };

  // A day that is already on the sheet keeps its own look.
  const joins = keys.includes(key);
  change.sheet = {
    cells: { [`day:${day.key}`]: null, ...(joins ? {} : { [`day:${key}`]: saved }) },
    fills: { [day.key]: null, ...(joins ? {} : { [key]: format.fills[day.key] ?? null }) },
  };
  const count = day.entries.length;
  return { change, message: `Moved ${count} ${count === 1 ? "entry" : "entries"} to ${dayLabel(date, endDate)}` };
}

const DEFAULTS: Record<string, string> = {
  title: SHEET_TITLE,
  unscheduled: UNSCHEDULED_HEADING,
  ...Object.fromEntries(SHEET.headings.map((heading, column) => [`heading:${column}`, heading])),
};

/** Turns what was typed into a cell into the change to save, or says why it can't be. */
export function editCell(key: string, typed: RichText, days: SheetDay[], format: SheetFormat): EditResult {
  const text = tidy(typed);
  if (cellEntries(key).length > 0) return editField(key, text);
  const day = days.find((item) => key === `day:${item.key}`);
  if (day) return editDate(day, text, format, days.map((item) => item.key));
  return { change: { entries: [], sheet: { cells: { [key]: sameText(text, richText(DEFAULTS[key] ?? "")) ? null : text } } } };
}

export function mergeChanges(changes: SheetChange[]): SheetChange {
  const patches = new Map<string, Partial<NewEngagement>>();
  for (const { id, patch } of changes.flatMap((change) => change.entries)) {
    const earlier = patches.get(id);
    patches.set(id, { ...earlier, ...patch, format: { ...earlier?.format, ...patch.format } });
  }
  return {
    entries: [...patches].map(([id, patch]) => ({ id, patch })),
    sheet: {
      cells: Object.assign({}, ...changes.map((change) => change.sheet?.cells)),
      fills: Object.assign({}, ...changes.map((change) => change.sheet?.fills)),
    },
  };
}

/** Applies one formatting change to whole cells. */
export function editCells(
  cells: SheetCell[],
  restyleText: (text: RichText, cell: SheetCell) => RichText,
  days: SheetDay[],
  format: SheetFormat
): SheetChange {
  return mergeChanges(
    cells.flatMap((cell) => {
      const result = editCell(cell.key, restyleText(cell.text, cell), days, format);
      return "change" in result ? [result.change] : [];
    })
  );
}

export const isEmptyChange = (change: SheetChange): boolean =>
  change.entries.length === 0 &&
  Object.keys(change.sheet?.cells ?? {}).length === 0 &&
  Object.keys(change.sheet?.fills ?? {}).length === 0;
