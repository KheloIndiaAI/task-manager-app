import { describe, expect, it } from "vitest";
import { blankTask, compareTasks, findDuplicate, focusGroups, nextDueDate, quadrantOf, urgencyOf } from "./task-logic";
import type { NewTask, Task } from "./types";

const today = "2026-06-15";
let count = 0;
const task = (patch: Partial<NewTask> = {}, title = "Task"): Task => ({
  ...blankTask(title),
  id: String(++count),
  createdAt: "2026-06-01T00:00:00Z",
  updatedAt: "2026-06-01T00:00:00Z",
  ...patch,
});

describe("urgencyOf", () => {
  it("rises as the date approaches", () => {
    const item = task({ dueDate: "2026-06-25" });
    expect(urgencyOf(item, "2026-06-15")).toBe("low");
    expect(urgencyOf(item, "2026-06-20")).toBe("medium");
    expect(urgencyOf(item, "2026-06-23")).toBe("high");
    expect(urgencyOf(item, "2026-06-25")).toBe("critical");
  });

  it("uses what was said when that is more urgent, and an override above all", () => {
    expect(urgencyOf(task({ statedUrgency: "critical" }), today)).toBe("critical");
    expect(urgencyOf(task({ statedUrgency: "critical", urgencyOverride: "low" }), today)).toBe("low");
  });
});

it("puts every open task in exactly one focus group", () => {
  const overdue = task({ dueDate: "2026-06-14", status: "in_progress" });
  const started = task({ status: "in_progress" });
  const due = task({ dueDate: today });
  const later = task();
  const groups = focusGroups([later, due, started, overdue, task({ status: "done" })], today);
  expect(groups).toEqual({ overdue: [overdue], inProgress: [started], today: [due], next: [later] });
});

it("sorts by urgency, then priority", () => {
  const soon = task({ dueDate: today });
  const important = task({ priority: "critical" });
  const minor = task({ priority: "low" });
  expect([minor, important, soon].sort(compareTasks(today))).toEqual([soon, important, minor]);
});

it("places tasks in the matrix", () => {
  expect(quadrantOf(task({ priority: "high", dueDate: today }), today)).toBe("now");
  expect(quadrantOf(task({ priority: "high" }), today)).toBe("schedule");
  expect(quadrantOf(task({ dueDate: today }), today)).toBe("quick");
  expect(quadrantOf(task(), today)).toBe("later");
});

it("skips missed repeats and keeps the day of the month", () => {
  expect(nextDueDate("2026-06-01", "weekly", today)).toBe("2026-06-22");
  expect(nextDueDate("2026-01-31", "monthly", "2026-02-28")).toBe("2026-03-31");
});

it("spots a likely duplicate without matching unrelated tasks", () => {
  const existing = task({}, "Send budget to Asha");
  expect(findDuplicate("Send Asha the budget", [existing])).toBe(existing);
  expect(findDuplicate("Book flights", [existing])).toBeNull();
});
