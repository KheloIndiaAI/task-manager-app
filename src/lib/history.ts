import { addDays, clockAt, formatDay } from "./dates";
import { compareEngagements, isPast } from "./engagement-logic";
import type { Engagement, SheetFormat, SheetSnapshot } from "./types";

/** The sheet as it stands on a day, with only the formatting that belongs to what is on it. */
export function snapshotOf(engagements: Engagement[], format: SheetFormat, today: string): Omit<SheetSnapshot, "savedAt"> {
  // The whole day's sheet, including meetings ticked off or ended during the day, but not ones ticked off before it.
  const entries = engagements
    .filter((entry) => !entry.deletedAt && !isPast(entry, today) && !(entry.doneAt && clockAt(new Date(entry.doneAt)).today < today))
    .sort(compareEngagements);
  const days = new Set(entries.flatMap(({ date, endDate }) => (date ? [endDate ? `${date}..${endDate}` : date] : [])));
  const keep = <T>(record: Record<string, T>, test: (key: string) => boolean) =>
    Object.fromEntries(Object.entries(record).filter(([key]) => test(key)));
  return {
    id: today,
    entries,
    format: {
      cells: keep(format.cells, (key) => !key.startsWith("day:") || days.has(key.slice(4))),
      fills: keep(format.fills, (key) => days.has(key)),
    },
  };
}

export interface HistoryDay {
  date: string;
  /** False for a day from before sheets were kept, which is put together from the meetings of that day. */
  saved: boolean;
  entries: Engagement[];
  format: SheetFormat;
}

/** The meeting as it was, with the contacts, attendees and link it has now. */
export function withPeople(entry: Engagement, now: Engagement | undefined): Engagement {
  return now ? { ...entry, contacts: now.contacts ?? [], attendees: now.attendees ?? [], link: now.link ?? "" } : entry;
}

/** Longer stretches than this are only listed under their first and last days. */
const LONGEST_STRETCH = 62;

/** Every earlier day there is something to show for, newest first. */
export function buildHistory(snapshots: SheetSnapshot[], engagements: Engagement[], today: string): HistoryDay[] {
  const days = new Map<string, HistoryDay>();
  const loose = new Map<string, Engagement[]>();
  for (const entry of engagements) {
    if (entry.deletedAt || entry.footer || !entry.date) continue;
    const last = entry.endDate ?? entry.date;
    let date = entry.date;
    for (let count = 0; date <= last && date < today; count++) {
      loose.set(date, [...(loose.get(date) ?? []), entry]);
      date = count < LONGEST_STRETCH ? addDays(date, 1) : last;
    }
  }
  for (const [date, entries] of loose) {
    days.set(date, { date, saved: false, entries: entries.sort(compareEngagements), format: { cells: {}, fills: {} } });
  }
  const now = new Map(engagements.map((entry) => [entry.id, entry]));
  for (const { id, entries, format } of snapshots) {
    // People are often noted after the day, so a kept sheet shows who is noted on the meeting now.
    if (id < today && entries.length > 0) days.set(id, { date: id, saved: true, entries: entries.map((entry) => withPeople(entry, now.get(entry.id))), format });
  }
  return [...days.values()].sort((a, b) => b.date.localeCompare(a.date));
}

/** Everything about a meeting that can be searched for, including how its date might be typed. */
export function haystack(entry: Engagement): string {
  const dates = [entry.date, entry.endDate].flatMap((date) =>
    date
      ? [
          date.split("-").reverse().join("."),
          formatDay(date, { day: "numeric", month: "short", year: "numeric", weekday: "long" }),
          formatDay(date, { day: "numeric", month: "long" }),
        ]
      : []
  );
  const people = [...(entry.contacts ?? []), ...(entry.attendees ?? [])].flatMap((person) => Object.values(person));
  return [entry.subject, entry.venue, entry.time ?? "", ...dates, ...people, entry.link ?? ""].join(" ").toLowerCase();
}

export interface HistoryMatch {
  entry: Engagement;
  /** The day whose sheet to open to see it: the day of the meeting where there is one. */
  day: string;
}

/** Meetings holding every word typed, each once however many days' sheets it is on, newest first. */
export function searchHistory(days: HistoryDay[], query: string, limit = 100): HistoryMatch[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const found = new Map<string, HistoryMatch>();
  // Newest first, so the first sheet a meeting turns up on is the last one it was on.
  for (const { date, entries } of days) {
    for (const entry of entries) {
      const known = found.get(entry.id);
      if (known) {
        if (date === entry.date) known.day = date;
        continue;
      }
      const text = haystack(entry);
      if (words.every((word) => text.includes(word))) found.set(entry.id, { entry, day: date });
    }
  }
  return [...found.values()]
    .sort((a, b) => (b.entry.date ?? b.day).localeCompare(a.entry.date ?? a.day) || compareEngagements(a.entry, b.entry))
    .slice(0, limit);
}
