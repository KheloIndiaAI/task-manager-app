import { describe, expect, it } from "vitest";
import {
  applyToEngagements,
  blankEngagement,
  compareEngagements,
  invertChange,
  isPast,
  mergeSheet,
  parseTimeStart,
} from "./engagement-logic";
import type { Engagement, SheetChange } from "./types";

const entry = (patch: Partial<Engagement> = {}): Engagement => ({
  ...blankEngagement("Meeting"),
  id: "1",
  createdAt: "2026-06-01T00:00:00Z",
  updatedAt: "2026-06-01T00:00:00Z",
  ...patch,
});

describe("parseTimeStart", () => {
  it("reads 12-hour times", () => {
    expect(parseTimeStart("05:00 PM")).toBe(17 * 60);
    expect(parseTimeStart("12:00 AM")).toBe(0);
    expect(parseTimeStart("12:30 PM")).toBe(12 * 60 + 30);
  });

  it("reads the first time in a range", () => {
    expect(parseTimeStart("10:00 AM - 12:00 PM")).toBe(10 * 60);
  });

  it("reads times written the short way, or with a dot", () => {
    expect(parseTimeStart("9 AM")).toBe(9 * 60);
    expect(parseTimeStart("7 PM onwards")).toBe(19 * 60);
    expect(parseTimeStart("10.30 AM")).toBe(10 * 60 + 30);
    expect(parseTimeStart("17:05PM")).toBe(17 * 60 + 5);
    expect(parseTimeStart("14.12.2026")).toBeNull();
    expect(parseTimeStart("2 sessions")).toBeNull();
  });

  it("gives the start of a range the PM written at its end, when that makes sense", () => {
    expect(parseTimeStart("04:00 - 05:00 PM")).toBe(16 * 60);
    expect(parseTimeStart("11:00 - 01:00PM")).toBe(11 * 60);
    expect(parseTimeStart("10:00 - 12:00 PM")).toBe(10 * 60);
  });

  it("takes the first number as-is when its own AM/PM isn't stated", () => {
    // Ambiguous ("10:00-12:00AM" could mean 10pm-12am); staying unadjusted keeps the
    // entry visible rather than risking hiding it on a wrong guess.
    expect(parseTimeStart("10:00-12:00AM")).toBe(10 * 60);
  });

  it("returns null when it can't be read", () => {
    expect(parseTimeStart(null)).toBeNull();
    expect(parseTimeStart("")).toBeNull();
    expect(parseTimeStart("morning")).toBeNull();
  });
});

describe("isPast", () => {
  const today = "2026-06-15";

  it("is never past for an unscheduled entry", () => {
    expect(isPast(entry({ date: null }), today, 0)).toBe(false);
  });

  it("goes by date alone across days", () => {
    expect(isPast(entry({ date: "2026-06-14" }), today, 0)).toBe(true);
    expect(isPast(entry({ date: "2026-06-16" }), today, 23 * 60)).toBe(false);
  });

  it("goes by time on the same day when it can be read", () => {
    const sameDay = entry({ date: today, time: "10:00 AM" });
    expect(isPast(sameDay, today, 9 * 60)).toBe(false);
    expect(isPast(sameDay, today, 11 * 60)).toBe(true);
  });

  it("stays for the whole day when the time can't be read", () => {
    expect(isPast(entry({ date: today, time: "all day" }), today, 23 * 60)).toBe(false);
  });
});

describe("compareEngagements", () => {
  it("orders by date, then by time, then unscheduled last", () => {
    const early = entry({ id: "a", date: "2026-06-15", time: "09:00 AM" });
    const late = entry({ id: "b", date: "2026-06-15", time: "02:00 PM" });
    const nextDay = entry({ id: "c", date: "2026-06-16" });
    const open = entry({ id: "d", date: null });
    expect([open, nextDay, late, early].sort(compareEngagements).map((item) => item.id)).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
  });

  it("puts an entry without a time first in its day, and one with an unreadable time last", () => {
    const at = (id: string, time: string | null) => entry({ id, date: "2026-06-15", time, createdAt: `2026-06-0${id}T00:00:00Z` });
    const list = [at("1", "02:00 PM"), at("2", "—"), at("3", "10:00 AM"), at("4", null)];
    expect(list.sort(compareEngagements).map((item) => item.id)).toEqual(["4", "3", "1", "2"]);
  });
});

describe("sheet changes", () => {
  it("applies a change and puts it back", () => {
    const red = [{ runs: [{ text: "Meeting", color: "#ff0000" }] }];
    const venue = [{ runs: [{ text: "Hall", bold: false }] }];
    const list = [entry({ id: "a", venue: "Hall", format: { venue } }), entry({ id: "b" })];
    const sheet = { cells: { title: red }, fills: {} };
    const change: SheetChange = {
      entries: [{ id: "a", patch: { time: "9 AM", format: { subject: red } } }],
      sheet: { cells: { title: null }, fills: { "2026-12-05": "#ffffff" } },
    };
    const changed = applyToEngagements(list, change);
    expect(changed[0]).toMatchObject({ time: "9 AM", format: { subject: red, venue } });
    expect(changed[1]).toBe(list[1]);
    expect(mergeSheet(sheet, change.sheet)).toEqual({ cells: {}, fills: { "2026-12-05": "#ffffff" } });

    const back = invertChange(change, list, sheet);
    expect(applyToEngagements(changed, back)[0]).toEqual({ ...list[0], format: { subject: null, venue } });
    expect(mergeSheet(mergeSheet(sheet, change.sheet), back.sheet)).toEqual(sheet);
  });
});
