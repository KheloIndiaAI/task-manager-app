import { describe, expect, it } from "vitest";
import type { Contact } from "./contacts";
import { blankEngagement } from "./engagement-logic";
import { searchEverything } from "./search";
import type { Engagement } from "./types";

// Made-up meetings and people only.
let nextId = 0;
const entry = (date: string | null, subject: string, more: Partial<Engagement> = {}): Engagement => ({
  ...blankEngagement(subject),
  id: `e${nextId++}`,
  date,
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
  ...more,
});
const contact = (name: string, engagementIds: string[], more: Partial<Contact> = {}): Contact => ({
  id: `c${nextId++}`,
  name,
  role: "",
  phones: [],
  emails: [],
  engagementIds,
  deletedAt: null,
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
  ...more,
});

const now = { today: "2026-12-14", minutes: 9 * 60 };

describe("searchEverything", () => {
  const first = entry("2026-11-03", "Hockey federation review", { venue: "Shastri Bhawan" });
  const second = entry("2026-12-10", "Hockey federation review", { doneAt: "2026-12-10T12:00:00Z" });
  const later = entry("2026-12-20", "Hockey federation review", { time: "11:00 AM" });
  const today = entry("2026-12-14", "Budget call", { time: "05:00 PM", contacts: [{ name: "Preeti Gautam" }] });
  const dropped = entry("2026-12-12", "Hockey squad selection", { cancelledAt: "2026-12-11T00:00:00Z" });
  const someday = entry(null, "Hockey stadium visit");
  const gone = entry("2026-12-01", "Hockey deleted", { deletedAt: "2026-12-02T00:00:00Z" });
  const footer = entry(null, "Hockey note", { footer: true });
  const all = [first, second, later, today, dropped, someday, gone, footer];
  const book = [contact("Anil Mehta", [first.id, later.id], { role: "Secretary", phones: ["919876543210"] })];

  it("lists every meeting with the words, the next ones first and the history newest first", () => {
    const found = searchEverything(all, book, "hockey", now);
    expect(found.upcoming.map((hit) => [hit.entry.id, hit.state])).toEqual([
      [later.id, "upcoming"],
      [someday.id, "unscheduled"],
    ]);
    expect(found.past.map((hit) => [hit.entry.id, hit.state])).toEqual([
      [dropped.id, "cancelled"],
      [second.id, "completed"],
      [first.id, "past"],
    ]);
  });

  it("needs every word, in any field", () => {
    const found = searchEverything(all, book, "review shastri", now);
    expect([...found.upcoming, ...found.past].map((hit) => hit.entry.id)).toEqual([first.id]);
  });

  it("finds meetings by a contact filed under them, and lists the contact with when they were last and next met", () => {
    const found = searchEverything(all, book, "anil", now);
    expect(found.upcoming.map((hit) => hit.entry.id)).toEqual([later.id]);
    expect(found.past.map((hit) => hit.entry.id)).toEqual([first.id]);
    expect(found.contacts.map(({ contact, meetings, last, next }) => [contact.name, meetings, last, next])).toEqual([
      ["Anil Mehta", 2, "2026-11-03", "2026-12-20"],
    ]);
    expect(searchEverything(all, book, "98765", now).past.map((hit) => hit.entry.id)).toEqual([first.id]);
  });

  it("finds people noted on the meeting itself, and today's meeting is today", () => {
    const found = searchEverything(all, [], "preeti", now);
    expect(found.upcoming.map((hit) => [hit.entry.id, hit.state])).toEqual([[today.id, "today"]]);
  });

  it("finds a meeting by its date", () => {
    const found = searchEverything(all, [], "3 nov", now);
    expect(found.past.map((hit) => hit.entry.id)).toEqual([first.id]);
  });

  it("finds nothing for nothing typed", () => {
    expect(searchEverything(all, book, "   ", now)).toEqual({ upcoming: [], past: [], contacts: [] });
  });
});
