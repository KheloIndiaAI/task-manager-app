import type { Engagement, NewEngagement, SheetChange, SheetFormat, SheetPatch } from "./types";

export function blankEngagement(subject: string): NewEngagement {
  return {
    date: null,
    endDate: null,
    time: null,
    subject,
    venue: "",
    tone: "normal",
    noteId: null,
    sourceQuote: null,
    footer: false,
    deletedAt: null,
  };
}

/** The minute of day a free-text time starts at ("05:00 PM", "10.30 AM", "9 AM"), or null when it can't be read. */
export function parseTimeStart(raw: string | null): number | null {
  const [start, end] = [...(raw ?? "").matchAll(/(?<![\d.:])(\d{1,2})(?:[:.](\d{2})(?![\d.:]))?\s*([ap]\.?\s?m\b)?/gi)].filter(
    ([, , minute, meridiem]) => minute || meridiem
  );
  if (!start) return null;
  const read = ([, hour, minute = "0"]: RegExpMatchArray, meridiem: string | undefined): number => {
    const isPm = /^p/i.test(meridiem ?? "");
    const isAm = /^a/i.test(meridiem ?? "");
    const value = Number(hour) + (isPm && Number(hour) < 12 ? 12 : 0) - (isAm && Number(hour) === 12 ? 12 : 0);
    return value > 23 || Number(minute) > 59 ? NaN : value * 60 + Number(minute);
  };
  // "04:00 - 05:00 PM" starts at 4 PM, but "11:00 - 01:00 PM" starts at 11 AM.
  const borrowed = !start[3] && end && /^p/i.test(end[3] ?? "") && read(start, "PM") <= read(end, end[3]);
  const minutes = read(start, borrowed ? "PM" : start[3]);
  return Number.isNaN(minutes) ? null : minutes;
}

/**
 * True once the entry's date (and, when readable, its start time) is behind the given moment.
 * An unscheduled entry (no date) is never past, and an unreadable time keeps it for the whole day.
 * Something that runs over several days stays until the last of them is over.
 */
export function isPast(
  entry: Pick<Engagement, "date" | "time"> & { endDate?: string | null },
  today: string,
  minutesNow: number
): boolean {
  if (!entry.date) return false;
  if (entry.endDate) return entry.endDate < today;
  if (entry.date < today) return true;
  if (entry.date > today) return false;
  const start = parseTimeStart(entry.time);
  return start !== null && start < minutesNow;
}

/**
 * By date, then by time. A stretch of days comes after the single day it starts on. Within a day, no
 * time at all comes first and one that can't be read comes last.
 */
export function compareEngagements(a: Engagement, b: Engagement): number {
  const date = (a.date ?? "9999-99-99").localeCompare(b.date ?? "9999-99-99");
  if (date !== 0) return date;
  const end = (a.endDate ?? "").localeCompare(b.endDate ?? "");
  if (end !== 0) return end;
  const place = ({ time }: Engagement) => (time ? (parseTimeStart(time) ?? 1440) : -1);
  return place(a) - place(b) || a.createdAt.localeCompare(b.createdAt);
}

/** What a day's label and colour are saved under: its date, or "first..last" for a stretch of days. */
export const dayKey = (date: string, endDate: string | null | undefined): string => (endDate ? `${date}..${endDate}` : date);

const words = (text: string | null | undefined) => (text ?? "").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

/** "4 PM", "4:00 p.m." and "04:00 PM" are the same time. */
const clock = (time: string | null) =>
  (time ?? "")
    .toLowerCase()
    .replace(/[\s.]+/g, "")
    .replace(/:00(?!\d)/g, "")
    .replace(/(^|\D)0(\d)/g, "$1$2");

/** Entries with the same key are the same meeting: same day or days, time, subject and venue, whatever the spacing or capitals. */
export const duplicateKey = (entry: Pick<Engagement, "footer" | "date" | "endDate" | "time" | "subject" | "venue">): string =>
  [entry.footer ? "footer" : "", entry.date ?? "", entry.endDate ?? "", clock(entry.time), words(entry.subject), words(entry.venue)].join("|");

/** Keeps the first of each meeting that is listed more than once. */
export function withoutDuplicates<T extends Engagement>(entries: T[]): T[] {
  const seen = new Set<string>();
  return entries.filter((entry) => {
    const key = duplicateKey(entry);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ---- Edits to the sheet ----

/** A patch holds only the fields whose formatting changed, so the others are kept. */
export function mergeEngagement(existing: Engagement, patch: Partial<NewEngagement>): Engagement {
  const merged = { ...existing, ...patch };
  return patch.format ? { ...merged, format: { ...existing.format, ...patch.format } } : merged;
}

const mergeKeys = <T>(existing: Record<string, T>, patch: Record<string, T | null> = {}): Record<string, T> =>
  Object.fromEntries(
    Object.entries({ ...existing, ...patch }).filter((pair): pair is [string, T] => pair[1] !== null)
  );

export const mergeSheet = (existing: SheetFormat, patch: SheetPatch = {}): SheetFormat => ({
  cells: mergeKeys(existing.cells, patch.cells),
  fills: mergeKeys(existing.fills, patch.fills),
});

export function applyToEngagements(engagements: Engagement[], change: SheetChange): Engagement[] {
  const patches = new Map(change.entries.map(({ id, patch }) => [id, patch]));
  return engagements.map((entry) => {
    const patch = patches.get(entry.id);
    return patch ? mergeEngagement(entry, patch) : entry;
  });
}

/** The change that puts everything back the way it was. */
export function invertChange(change: SheetChange, engagements: Engagement[], sheet: SheetFormat): SheetChange {
  const before = <T>(existing: Record<string, T>, patch: Record<string, T | null> = {}) =>
    Object.fromEntries(Object.keys(patch).map((key) => [key, existing[key] ?? null]));
  return {
    entries: change.entries.flatMap(({ id, patch }) => {
      const entry = engagements.find((item) => item.id === id);
      if (!entry) return [];
      const { format, ...fields } = patch;
      const old = Object.fromEntries(Object.keys(fields).map((key) => [key, entry[key as keyof Engagement]]));
      return [{ id, patch: format ? { ...old, format: before({ ...entry.format }, { ...format }) } : old }];
    }),
    sheet: { cells: before(sheet.cells, change.sheet?.cells), fills: before(sheet.fills, change.sheet?.fills) },
  };
}
