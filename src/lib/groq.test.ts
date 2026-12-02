import { describe, expect, it } from "vitest";
import { calendar, parseExtraction, splitTranscript } from "./groq";

const transcript = "Please call the plumber, today if you can.";
const reply = (tasks: unknown) => JSON.stringify({ summary: "A call.", tasks });

describe("parseExtraction", () => {
  it("reads a good reply", () => {
    const result = parseExtraction(
      reply([{ title: "Call plumber", dueDate: "2026-06-15", priority: "high", urgency: "high", owners: ["Asha"] }]),
      transcript
    );
    expect(result?.suggestions[0]).toMatchObject({ title: "Call plumber", priority: "high", owners: ["Asha"] });
  });

  it("returns null for an unreadable reply, not an empty list", () => {
    expect(parseExtraction("not json", transcript)).toBeNull();
    expect(parseExtraction("null", transcript)).toBeNull();
    expect(parseExtraction(JSON.stringify({ summary: "s" }), transcript)).toBeNull();
    expect(parseExtraction(reply([]), transcript)?.suggestions).toEqual([]);
  });

  it("keeps a quote only when it was really said", () => {
    const quotes = ["call the plumber today", "sell the house"].map((sourceQuote) => ({ title: "x", sourceQuote }));
    const result = parseExtraction(reply(quotes), transcript);
    expect(result?.suggestions.map((item) => item.sourceQuote)).toEqual(["call the plumber today", null]);
  });

  it("drops untitled tasks and repairs bad values", () => {
    const result = parseExtraction(
      reply([{ description: "untitled" }, { title: "x".repeat(300), priority: "SUPER", dueDate: "2026-02-30" }]),
      transcript
    );
    expect(result?.suggestions).toHaveLength(1);
    expect(result?.suggestions[0]).toMatchObject({ priority: "medium", urgency: "low", dueDate: null });
    expect(result?.suggestions[0].title).toHaveLength(200);
  });
});

it("gives the model real weekday dates", () => {
  const days = calendar("2026-12-02").split("\n");
  expect(days[0]).toBe("Wednesday 2026-12-02 (today, aaj)");
  expect(days[2]).toBe("Friday 2026-12-04 (day after tomorrow, parso)");
});

it("splits a long transcript at sentence ends without losing words", () => {
  const long = "This is a sentence about work. ".repeat(40).trim();
  const parts = splitTranscript(long, 300);
  expect(parts.length).toBeGreaterThan(1);
  expect(parts.every((part) => part.length <= 300 && part.endsWith("."))).toBe(true);
  expect(parts.join(" ")).toBe(long);
});
