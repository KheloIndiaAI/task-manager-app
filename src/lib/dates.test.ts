import { expect, it } from "vitest";
import { addDays, addMonths, daysBetween, isRealDate, todayISO } from "./dates";

it("uses the app's time zone for today, not UTC", () => {
  const lateEveningUtc = new Date("2026-06-15T20:00:00Z");
  expect(todayISO(lateEveningUtc, "Asia/Kolkata")).toBe("2026-06-16");
  expect(todayISO(lateEveningUtc, "UTC")).toBe("2026-06-15");
});

it("adds days and months across boundaries", () => {
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
  expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
  expect(daysBetween("2026-02-27", "2026-03-01")).toBe(2);
});

it("rejects dates that don't exist", () => {
  expect(isRealDate("2026-02-30")).toBe(false);
  expect(isRealDate("2026-13-01")).toBe(false);
  expect(isRealDate("2028-02-29")).toBe(true);
});
