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

describe("parseExtraction engagements", () => {
  const withEngagements = (engagements: unknown) =>
    JSON.stringify({ summary: "A call.", tasks: [], engagements });

  it("reads a good engagement", () => {
    const result = parseExtraction(
      withEngagements([{ subject: "Review meeting", venue: "VC", date: "2026-06-15", time: "10:00 AM", tone: "flag" }]),
      transcript
    );
    expect(result?.engagements[0]).toMatchObject({ subject: "Review meeting", venue: "VC", tone: "flag" });
  });

  it("reads a stretch of days, and a footer line without a date", () => {
    const result = parseExtraction(
      withEngagements([
        { subject: "Study visit", venue: "Bengaluru", date: "2026-12-26", endDate: "2026-12-30", time: null, tone: "travel", footer: false },
        { subject: "Visit", date: "2026-12-26", endDate: "2026-12-20" },
        { subject: "Meeting to be scheduled with J&K Secy", venue: "Srinagar", date: "2026-12-26", time: "4 PM", footer: true },
      ]),
      transcript
    );
    expect(result?.engagements.map(({ date, endDate, time, venue, footer }) => ({ date, endDate, time, venue, footer }))).toEqual([
      { date: "2026-12-26", endDate: "2026-12-30", time: null, venue: "Bengaluru", footer: false },
      { date: "2026-12-26", endDate: null, time: null, venue: "", footer: false },
      { date: null, endDate: null, time: null, venue: "", footer: true },
    ]);
  });

  it("defaults to an empty list when missing, not a failure", () => {
    expect(parseExtraction(reply([]), transcript)?.engagements).toEqual([]);
  });

  it("drops subject-less entries and falls back to a normal tone", () => {
    const result = parseExtraction(
      withEngagements([{ venue: "x" }, { subject: "Call", tone: "URGENT" }]),
      transcript
    );
    expect(result?.engagements).toHaveLength(1);
    expect(result?.engagements[0]).toMatchObject({ subject: "Call", tone: "normal", date: null });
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

describe("parseExtraction people", () => {
  const note = "+91 98765 43210 Anil Mehta Retd IAS Advisor to State Govt\n\nHe will come and meet tomorrow at 1030";
  const meeting = (people: unknown) => ({ subject: "Meeting with Anil Mehta", date: "2026-12-15", time: "10:30 AM", people });
  const replyWith = (engagements: unknown[], people: unknown = []) => JSON.stringify({ summary: "", tasks: [], engagements, people });

  it("keeps the people on their meeting, with the number in the note", () => {
    const result = parseExtraction(
      replyWith([meeting([{ name: "Anil Mehta", role: "Retd IAS, Advisor to State Govt", phones: ["+91 98765 43210"], emails: [] }])]),
      note
    );
    expect(result?.engagements[0].people).toEqual([
      { name: "Anil Mehta", role: "Retd IAS, Advisor to State Govt", phones: ["919876543210"], emails: [] },
    ]);
    expect(result?.people).toEqual([]);
  });

  it("drops a number or address the note doesn't have", () => {
    const result = parseExtraction(
      replyWith([meeting([{ name: "Anil Mehta", role: "", phones: ["98765 43210", "91234 56789"], emails: ["anil@example.com"] }])]),
      note
    );
    expect(result?.engagements[0].people[0]).toMatchObject({ phones: ["919876543210"], emails: [] });
  });

  it("gives the only person the numbers and addresses the AI left out", () => {
    const result = parseExtraction(replyWith([meeting([{ name: "Anil Mehta", role: "", phones: [], emails: [] }])]), `${note} anil.mehta@example.org`);
    expect(result?.engagements[0].people[0]).toMatchObject({ phones: ["919876543210"], emails: ["anil.mehta@example.org"] });
  });

  it("reads people who belong to no meeting, and copes with a reply that has none", () => {
    const result = parseExtraction(replyWith([], [{ name: "Ravi", role: "", phones: ["9876543210"], emails: [] }]), "Ravi 9876543210");
    expect(result?.people).toEqual([{ name: "Ravi", role: "", phones: ["919876543210"], emails: [] }]);
    const older = parseExtraction(JSON.stringify({ summary: "", tasks: [], engagements: [{ subject: "Lunch" }] }), "Lunch");
    expect(older?.engagements[0].people).toEqual([]);
    expect(older?.people).toEqual([]);
  });
});
