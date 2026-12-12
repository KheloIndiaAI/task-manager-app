import { describe, expect, it } from "vitest";
import { EMPTY_FORMAT, sheetContent } from "./engagement-sheet";
import { fitSheet, isOverfull, isShrunk, layoutDay, PAGE, sheetHeight } from "./sheet-layout";
import { measureByTable } from "./sheet-measure";
import type { Engagement } from "./types";
import { blankEngagement } from "./engagement-logic";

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
  return fitSheet(sheetContent(entries, EMPTY_FORMAT, "2026-12-03"), measureByTable, { fill });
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

  it("gives a nearly empty sheet a little more room, without huge text or stretched rows", () => {
    const sheet = fit(1, 1, "Review meeting", true);
    expect(sheet.days[0].lines.find((line) => line.subject)!.subject!.base.fit).toBeLessThanOrEqual(15.5);
    expect(sheet.scale.days[0].space).toBeGreaterThan(1);
    expect(sheet.scale.days[0].space).toBeLessThanOrEqual(2.5);
    expect(height(sheet)).toBeLessThanOrEqual(ROOM);
  });

  it("does not change a sheet that is too full for one page when printing", () => {
    const printed = fit(10, 2, "Review of the infrastructure and PPP proposals with the PMU team", true);
    const plain = fit(10, 2, "Review of the infrastructure and PPP proposals with the PMU team");
    expect(JSON.stringify(printed.scale)).toBe(JSON.stringify(plain.scale));
  });

  it("never makes the text smaller: it tightens the spacing only as far as it needs to, to stay on one page", () => {
    const sheet = fit(5, 4);
    expect(isShrunk(sheet)).toBe(true);
    expect(height(sheet)).toBeLessThanOrEqual(ROOM);
    expect(sizes(sheet).every((size) => size.subject === 11 && size.venue === 10 && size.time === 11)).toBe(true);
    expect(sheet.scale.page.space).toBeGreaterThan(0.4);
  });

  it("goes on to a second page at full size when even the tightest spacing is not enough", () => {
    const sheet = fit(20, 4);
    expect(height(sheet)).toBeGreaterThan(ROOM);
    expect(isOverfull(sheet, measureByTable)).toBe(true);
    expect(sizes(sheet).every((size) => size.subject === 11)).toBe(true);
    expect(sheet.scale.page.space).toBeCloseTo(0.4);
  });

  it("leaves sizes picked by hand alone", () => {
    expect(fit(20, 4).days[0].lines[1].subject!.base.manual).toBe(1);
  });
});
