import { describe, expect, it } from "vitest";
import {
  applyToEngagements,
  blankEngagement,
  compareEngagements,
  tidyTime,
  invertChange,
  isOver,
  isPast,
  mergeSheet,
  parseTimeEnd,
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
    expect(isPast(entry({ date: null }), today)).toBe(false);
  });

  it("is past once its day has gone", () => {
    expect(isPast(entry({ date: "2026-06-14" }), today)).toBe(true);
    expect(isPast(entry({ date: "2026-06-16" }), today)).toBe(false);
  });

  it("keeps today's entries all day, whatever their time", () => {
    expect(isPast(entry({ date: today, time: "12:00 AM" }), today)).toBe(false);
  });

  it("keeps a stretch of days until its last day has gone", () => {
    expect(isPast(entry({ date: "2026-06-12", endDate: today }), today)).toBe(false);
    expect(isPast(entry({ date: "2026-06-12", endDate: "2026-06-14" }), today)).toBe(true);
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

  it("puts an entry without a time after the day's timed ones, even one with an unreadable time", () => {
    const at = (id: string, time: string | null) => entry({ id, date: "2026-06-15", time, createdAt: `2026-06-0${id}T00:00:00Z` });
    const list = [at("1", "02:00 PM"), at("2", "—"), at("3", "10:00 AM"), at("4", null)];
    expect(list.sort(compareEngagements).map((item) => item.id)).toEqual(["3", "1", "2", "4"]);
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

describe("when a meeting is over", () => {
  const at = (time: string | null, more: Partial<Engagement> = {}) => ({
    ...blankEngagement("Meeting"),
    id: "x",
    date: "2026-12-09",
    time,
    // Added the day before, so the sheet had it before it began.
    createdAt: "2026-12-08T04:30:00.000Z",
    updatedAt: "2026-12-08T04:30:00.000Z",
    ...more,
  });
  const now = (hour: number, minute = 0) => ({ today: "2026-12-09", minutes: hour * 60 + minute });

  it("reads the end of a range, or else the start", () => {
    expect(parseTimeEnd("11:00 AM - 01:00 PM")).toBe(13 * 60);
    expect(parseTimeEnd("11:00 - 01:00 PM")).toBe(13 * 60);
    expect(parseTimeEnd("11:30 AM - 1:00")).toBe(13 * 60);
    expect(parseTimeEnd("07:00 PM onwards")).toBe(19 * 60);
    expect(parseTimeEnd("11:00 PM - 01:00 AM")).toBe(23 * 60);
    expect(parseTimeEnd("Evening")).toBeNull();
  });

  it("leaves the sheet an hour after it ends", () => {
    expect(isOver(at("10:30 AM"), now(11, 29))).toBe(false);
    expect(isOver(at("10:30 AM"), now(11, 30))).toBe(true);
    expect(isOver(at("11:00 AM - 01:00 PM"), now(13, 59))).toBe(false);
    expect(isOver(at("11:00 AM - 01:00 PM"), now(14, 0))).toBe(true);
  });

  it("stays all day without a time, until ticked off, and on later days", () => {
    expect(isOver(at(null), now(23, 59))).toBe(false);
    expect(isOver(at("Evening"), now(23, 59))).toBe(false);
    expect(isOver(at(null, { doneAt: "2026-12-09T05:00:00.000Z" }), now(9))).toBe(true);
    expect(isOver(at("10:30 AM", { date: "2026-12-10" }), now(23))).toBe(false);
    expect(isOver(at(null, { date: "2026-12-08" }), now(0))).toBe(true);
    expect(isOver(at("09:00 AM", { date: "2026-12-07", endDate: "2026-12-10" }), now(23))).toBe(false);
  });

  it("stays for the day when it was added after it was over", () => {
    // Added at 2 PM in India for a meeting at 10 AM.
    expect(isOver(at("10:00 AM", { createdAt: "2026-12-09T08:30:00.000Z" }), now(15))).toBe(false);
  });
});

describe("tidyTime", () => {
  it("writes hand-typed times the way the sheet does", () => {
    expect(tidyTime("5 pm")).toBe("05:00 PM");
    expect(tidyTime("10.30am")).toBe("10:30 AM");
    expect(tidyTime("11:00 a.m.")).toBe("11:00 AM");
    expect(tidyTime("10am - 12pm")).toBe("10:00 AM - 12:00 PM");
    expect(tidyTime("10:30 AM to 1 PM")).toBe("10:30 AM - 01:00 PM");
  });
  it("leaves anything else as typed", () => {
    expect(tidyTime("07:00 PM onwards")).toBe("07:00 PM onwards");
    expect(tidyTime("evening")).toBe("evening");
    expect(tidyTime("1530")).toBe("1530");
    expect(tidyTime("13 pm")).toBe("13 pm");
    expect(tidyTime(" 04:00 PM ")).toBe("04:00 PM");
  });
});
