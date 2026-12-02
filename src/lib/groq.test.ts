import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fallbackPriorityUrgency, tryParseExtraction } from "./groq";

describe("fallbackPriorityUrgency", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("defaults to medium/low with no due date", () => {
    expect(fallbackPriorityUrgency(null)).toEqual({ priority: "medium", urgency: "low" });
  });

  it("is high/critical when overdue", () => {
    expect(fallbackPriorityUrgency("2026-06-14")).toEqual({ priority: "high", urgency: "critical" });
  });

  it("is high/high within 2 days", () => {
    expect(fallbackPriorityUrgency("2026-06-17")).toEqual({ priority: "high", urgency: "high" });
  });

  it("is medium/medium within a week", () => {
    expect(fallbackPriorityUrgency("2026-06-20")).toEqual({ priority: "medium", urgency: "medium" });
  });

  it("is medium/low further out", () => {
    expect(fallbackPriorityUrgency("2026-07-15")).toEqual({ priority: "medium", urgency: "low" });
  });
});

describe("tryParseExtraction", () => {
  it("parses a clean JSON response", () => {
    const raw = JSON.stringify({
      summary: "Call the plumber.",
      tasks: [{ title: "Call plumber", description: "", dueDate: null, priority: "high", urgency: "high" }],
    });
    const result = tryParseExtraction(raw);
    expect(result?.summary).toBe("Call the plumber.");
    expect(result?.tasks).toHaveLength(1);
    expect(result?.tasks[0].title).toBe("Call plumber");
  });

  it("strips markdown code fences", () => {
    const raw = "```json\n" + JSON.stringify({ summary: "s", tasks: [] }) + "\n```";
    expect(tryParseExtraction(raw)?.summary).toBe("s");
  });

  it("returns null for unparseable garbage", () => {
    expect(tryParseExtraction("not json at all")).toBeNull();
  });

  it("drops tasks missing a title", () => {
    const raw = JSON.stringify({ summary: "s", tasks: [{ description: "no title here" }] });
    expect(tryParseExtraction(raw)?.tasks).toHaveLength(0);
  });

  it("coerces an invalid priority/urgency to medium", () => {
    const raw = JSON.stringify({
      summary: "s",
      tasks: [{ title: "x", priority: "SUPER DUPER URGENT", urgency: "whenever" }],
    });
    const task = tryParseExtraction(raw)?.tasks[0];
    expect(task?.priority).toBe("medium");
    expect(task?.urgency).toBe("medium");
  });

  it("truncates an overly long title to 200 characters", () => {
    const raw = JSON.stringify({ summary: "s", tasks: [{ title: "x".repeat(300) }] });
    expect(tryParseExtraction(raw)?.tasks[0].title.length).toBe(200);
  });

  it("defaults tasks to an empty array when missing", () => {
    const raw = JSON.stringify({ summary: "s" });
    expect(tryParseExtraction(raw)?.tasks).toEqual([]);
  });
});
