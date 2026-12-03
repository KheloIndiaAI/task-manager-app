import { describe, expect, it } from "vitest";
import { blankEngagement } from "./engagement-logic";
import { EMPTY_FORMAT, sheetContent } from "./engagement-sheet";
import { fitSheet, isShrunk, PAGE, sheetHeight } from "./sheet-layout";
import { measureByTable } from "./sheet-measure";
import type { Engagement } from "./types";

const SUBJECT = "Meeting with the nodal officers regarding the Action Taken Report of past conferences and the road ahead";

const fit = (days: number, perDay: number, subject = SUBJECT) => {
  const entries = Array.from({ length: days * perDay }, (_, index): Engagement => ({
    ...blankEngagement(subject),
    id: String(index),
    date: `2026-12-${String(4 + Math.floor(index / perDay)).padStart(2, "0")}`,
    time: "10:00 AM",
    venue: `Conference Hall ${index}, NITI Aayog`,
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
  }));
  return fitSheet(sheetContent(entries, EMPTY_FORMAT, "2026-12-03", 0), measureByTable);
};
const sizes = (sheet: ReturnType<typeof fit>) =>
  sheet.days.map((day) => {
    const line = day.lines[day.lines.length - 1];
    return { subject: line.subject!.base.fit, venue: line.venue!.cell!.base.fit, time: line.time!.base.fit };
  });
const height = (sheet: ReturnType<typeof fit>) => sheetHeight(sheet, measureByTable);
const ROOM = PAGE.height - PAGE.top - PAGE.bottom;

describe("fitSheet", () => {
  it("leaves a sheet that fits at full size", () => {
    const sheet = fit(5, 2);
    expect(isShrunk(sheet)).toBe(false);
    expect(new Set(sizes(sheet).map((size) => size.subject))).toEqual(new Set([11]));
  });

  it("shrinks only the subjects and venues of later dates when that is enough", () => {
    const sheet = fit(10, 2, "Review of the infrastructure and PPP proposals with the PMU team");
    const all = sizes(sheet);
    expect(height(sheet)).toBeLessThanOrEqual(ROOM);
    expect(all[0]).toEqual({ subject: 11, venue: 10, time: 11 });
    expect(all[9].subject).toBeLessThan(11);
    expect(all[9].venue).toBeLessThan(10);
    expect(all.every((size, index) => index === 0 || size.subject <= all[index - 1].subject)).toBe(true);
    expect(all.every((size) => size.time === 11)).toBe(true);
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
