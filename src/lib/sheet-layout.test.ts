import { describe, expect, it } from "vitest";
import { blankEngagement } from "./engagement-logic";
import { EMPTY_FORMAT, sheetContent } from "./engagement-sheet";
import { fitSheet, isShrunk, layoutDay, PAGE, sheetHeight } from "./sheet-layout";
import { measureByTable } from "./sheet-measure";
import type { Engagement } from "./types";

const SUBJECT = "Meeting with the nodal officers regarding the Action Taken Report of past conferences and the road ahead";

const fit = (days: number, perDay: number, subject = SUBJECT, fill = false) => {
  const entries = Array.from({ length: days * perDay }, (_, index): Engagement => ({
    ...blankEngagement(subject),
    id: String(index),
    date: `2026-12-${String(4 + Math.floor(index / perDay)).padStart(2, "0")}`,
    time: "10:00 AM",
    venue: `Conference Hall ${index}, NITI Aayog`,
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
  }));
  return fitSheet(sheetContent(entries, EMPTY_FORMAT, "2026-12-03", 0), measureByTable, { fill });
};
const sizes = (sheet: ReturnType<typeof fit>) =>
  sheet.days.map((day) => {
    const line = day.lines[day.lines.length - 1];
    return { subject: line.subject!.base.fit, venue: line.venue!.cell!.base.fit, time: line.time!.base.fit };
  });
const height = (sheet: ReturnType<typeof fit>) => sheetHeight(sheet, measureByTable);
const ROOM = PAGE.height - PAGE.top - PAGE.bottom;

describe("fitSheet", () => {
  it("leaves a sheet that fits at full size, which is how the downloads are made", () => {
    const sheet = fit(5, 2);
    expect(isShrunk(sheet)).toBe(false);
    expect(new Set(sizes(sheet).map((size) => size.subject))).toEqual(new Set([11]));
    expect(sheet.scale.page.when).toBe(1);
  });

  it("makes a short sheet's text larger, all alike, until it takes up the page, when printing", () => {
    const sheet = fit(5, 2, SUBJECT, true);
    expect(isShrunk(sheet)).toBe(false);
    const subjects = new Set(sizes(sheet).map((size) => size.subject));
    expect(subjects.size).toBe(1);
    expect([...subjects][0]).toBeGreaterThan(11);
    expect(height(sheet)).toBeLessThanOrEqual(ROOM);
    expect(height(sheet)).toBeGreaterThan(ROOM * 0.9);
    // The date column widens with the text, so each date and time still has a line to itself.
    for (const day of sheet.days) {
      expect(layoutDay(day, measureByTable).rows.every((row) => row.when.length <= 1)).toBe(true);
    }
  });

  it("fills the page with taller days when there is very little on it, without huge text", () => {
    const sheet = fit(1, 1, "Review meeting", true);
    expect(sheet.days[0].lines.find((line) => line.subject)!.subject!.base.fit).toBeLessThanOrEqual(15.5);
    expect(height(sheet)).toBeGreaterThan(ROOM * 0.9);
    expect(height(sheet)).toBeLessThanOrEqual(ROOM);
  });

  it("does not change a sheet that is too full for one page when printing", () => {
    const printed = fit(10, 2, "Review of the infrastructure and PPP proposals with the PMU team", true);
    const plain = fit(10, 2, "Review of the infrastructure and PPP proposals with the PMU team");
    expect(JSON.stringify(printed.scale)).toBe(JSON.stringify(plain.scale));
  });

  it("makes the text smaller from the bottom of the page up, only as far up as it needs to", () => {
    const sheet = fit(10, 2, "Review of the infrastructure and PPP proposals with the PMU team");
    const all = sizes(sheet);
    expect(height(sheet)).toBeLessThanOrEqual(ROOM);
    // The top of the page stays at full size, and the last day is the smallest.
    expect(all.slice(0, 5).every((size) => size.subject === 11 && size.venue === 10 && size.time === 11)).toBe(true);
    expect(all[9].subject).toBeLessThan(11);
    expect(all[9].venue).toBeLessThan(10);
    expect(all[9].time).toBeLessThan(11);
    expect(all.every((size, index) => index === 0 || size.subject <= all[index - 1].subject)).toBe(true);
  });

  it("leaves today's blank lines in, and makes later days smaller for them", () => {
    const entries = (perDay: number) =>
      Array.from({ length: 6 * perDay }, (_, index): Engagement => ({
        ...blankEngagement(`${SUBJECT} ${index}`),
        id: String(index),
        date: `2026-12-${String(3 + Math.floor(index / perDay)).padStart(2, "0")}`,
        time: `${String(9 + (index % perDay)).padStart(2, "0")}:00 AM`,
        createdAt: "2026-12-01T00:00:00Z",
        updatedAt: "2026-12-01T00:00:00Z",
      }));
    const sheet = fitSheet(sheetContent(entries(4), EMPTY_FORMAT, "2026-12-03", 0), measureByTable);
    expect(sheet.days[0].lines.filter((line) => line.gap)).toHaveLength(3);
    // The date on a line of its own, then an entry, a blank line, an entry and so on, all at full size.
    expect(sheet.days[0].lines.map((line) => (line.gap ? "gap" : line.subject ? line.subject.base.fit : "date"))).toEqual(["date", 11, "gap", 11, "gap", 11, "gap", 11]);
    expect(sheet.days.slice(1).every((day) => day.lines.every((line) => !line.gap))).toBe(true);
    expect(height(sheet)).toBeLessThanOrEqual(ROOM);
  });

  it("shrinks everything when there is far too much, and still fits one page", () => {
    const sheet = fit(20, 4);
    expect(height(sheet)).toBeLessThanOrEqual(ROOM);
    expect(height(sheet)).toBeGreaterThan(ROOM * 0.9);
    expect(sizes(sheet)[0].subject).toBeLessThan(8);
  });

  it("leaves a size picked by hand alone until nothing else is left", () => {
    const size = (sheet: ReturnType<typeof fit>) => sheet.days[0].lines[1].subject!.base.manual;
    expect(size(fit(8, 3))).toBe(1);
    expect(size(fit(20, 4))).toBeLessThan(1);
  });
});
