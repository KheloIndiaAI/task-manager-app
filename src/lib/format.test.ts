import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatDueDate } from "./format";

describe("formatDueDate", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns 'none' tone for no due date", () => {
    expect(formatDueDate(null).tone).toBe("none");
  });

  it("marks yesterday as overdue", () => {
    expect(formatDueDate("2026-06-14").tone).toBe("overdue");
  });

  it("marks today as today", () => {
    expect(formatDueDate("2026-06-15").tone).toBe("today");
  });

  it("marks tomorrow as soon", () => {
    expect(formatDueDate("2026-06-16").tone).toBe("soon");
  });

  it("marks six days out as soon", () => {
    expect(formatDueDate("2026-06-21").tone).toBe("soon");
  });

  it("marks a week or more out as later", () => {
    expect(formatDueDate("2026-06-22").tone).toBe("later");
  });
});
