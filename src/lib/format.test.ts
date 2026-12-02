import { describe, expect, it } from "vitest";
import { formatDueDate, formatSeconds } from "./format";

const today = "2026-06-15"; // A Monday.

describe("formatDueDate", () => {
  it.each([
    [null, "No date", "none"],
    ["2026-06-12", "3 days late", "overdue"],
    ["2026-06-14", "Yesterday", "overdue"],
    ["2026-06-15", "Today", "today"],
    ["2026-06-16", "Tomorrow", "soon"],
    ["2026-06-19", "Friday", "soon"],
    ["2026-07-20", "20 Jul", "later"],
  ])("%s is %s", (date, label, tone) => {
    expect(formatDueDate(date, today)).toEqual({ label, tone });
  });
});

it("formats recording time", () => {
  expect(formatSeconds(65)).toBe("1:05");
});
