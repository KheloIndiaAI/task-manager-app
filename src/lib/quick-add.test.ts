import { expect, it } from "vitest";
import { parseQuickAdd } from "./quick-add";

const today = "2026-06-15"; // A Monday.

it("reads date, priority, owner and repeat out of one line", () => {
  expect(parseQuickAdd("Send budget tomorrow !high @Asha every week", today)).toEqual({
    title: "Send budget",
    dueDate: "2026-06-16",
    priority: "high",
    statedUrgency: "low",
    owners: ["Asha"],
    repeat: "weekly",
  });
});

it.each([
  ["Call Ravi by friday", "Call Ravi", "2026-06-19"],
  ["Call Ravi on monday", "Call Ravi", "2026-06-22"],
  ["Pay rent in 10 days", "Pay rent", "2026-06-25"],
  ["Call Ravi", "Call Ravi", null],
])("%s", (input, title, dueDate) => {
  expect(parseQuickAdd(input, today)).toMatchObject({ title, dueDate });
});

it("treats urgent words as time pressure and leaves them in the title", () => {
  expect(parseQuickAdd("Fix leak ASAP", today)).toMatchObject({ title: "Fix leak ASAP", statedUrgency: "critical" });
});

it("gives a repeating task a first date", () => {
  expect(parseQuickAdd("Water plants daily", today)).toMatchObject({ dueDate: today, repeat: "daily" });
});

it("leaves an email address alone", () => {
  expect(parseQuickAdd("Write to asha@example.com", today)).toMatchObject({
    title: "Write to asha@example.com",
    owners: [],
  });
});
