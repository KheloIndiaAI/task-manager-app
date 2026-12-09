import { describe, expect, it } from "vitest";
import { blankEngagement } from "./engagement-logic";
import { buildHistory, searchHistory, snapshotOf } from "./history";
import { directory, readNames, tidyPeople } from "./people";
import type { Engagement, SheetSnapshot } from "./types";

let nextId = 0;
const entry = (date: string | null, subject: string, more: Partial<Engagement> = {}): Engagement => ({
  ...blankEngagement(subject),
  id: String(nextId++),
  date,
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
  ...more,
});
const format = {
  cells: { title: [{ runs: [{ text: "T" }] }], "day:2026-12-01": [{ runs: [{ text: "old" }] }], "day:2026-12-09": [{ runs: [{ text: "x" }] }] },
  fills: { "2026-12-01": "#ffffff", "2026-12-09": "#ffff00" },
};
const snapshot = (date: string, list: Engagement[]): SheetSnapshot => ({ ...snapshotOf(list, format, date), savedAt: `${date}T10:00:00Z` });

describe("snapshotOf", () => {
  it("keeps what is on the sheet that day, with only its own formatting", () => {
    const copy = snapshotOf([entry("2026-12-01", "Gone"), entry("2026-12-09", "Ahead")], format, "2026-12-08");
    expect(copy.entries.map((item) => item.subject)).toEqual(["Ahead"]);
    expect(Object.keys(copy.format.cells)).toEqual(["title", "day:2026-12-09"]);
    expect(Object.keys(copy.format.fills)).toEqual(["2026-12-09"]);
  });
});

describe("history", () => {
  const review = entry("2026-12-07", "Budget review", { venue: "SAI", contacts: [{ name: "Preeti Gautam", phone: "98100 00000" }] });
  const later = entry("2026-12-20", "Federations meet");
  const dropped = entry("2026-12-07", "Called off later");
  const saved = [snapshot("2026-12-06", [review, later]), snapshot("2026-12-07", [review, later, dropped])];
  const old = entry("2026-12-02", "Before sheets were kept");
  const days = buildHistory(saved, [review, later, old, entry("2026-12-08", "Today")], "2026-12-08");

  it("lists earlier days, newest first, using the kept sheet where there is one", () => {
    expect(days.map((day) => [day.date, day.saved, day.entries.length])).toEqual([
      ["2026-12-07", true, 3],
      ["2026-12-06", true, 2],
      ["2026-12-02", false, 1],
    ]);
  });

  it("shows people noted on a meeting after the day's sheet was kept", () => {
    const after = { ...later, attendees: [{ name: "Meena" }], link: "https://meet.google.com/abc-defg-hij" };
    const [latest] = buildHistory(saved, [after], "2026-12-08");
    const found = latest.entries.find((item) => item.id === later.id);
    expect(found?.attendees).toEqual([{ name: "Meena" }]);
    expect(found?.link).toBe("https://meet.google.com/abc-defg-hij");
    expect(searchHistory([latest], "abc-defg").map((match) => match.entry.id)).toEqual([later.id]);
  });

  it("finds a meeting once, by any word, person or date, on the day it was held", () => {
    const found = (query: string) => searchHistory(days, query).map((match) => [match.entry.subject, match.day]);
    expect(found("budget")).toEqual([["Budget review", "2026-12-07"]]);
    expect(found("preeti sai")).toEqual([["Budget review", "2026-12-07"]]);
    expect(found("98100")).toEqual([["Budget review", "2026-12-07"]]);
    expect(found("07.12.2026 called")).toEqual([["Called off later", "2026-12-07"]]);
    expect(found("federations")).toEqual([["Federations meet", "2026-12-07"]]);
    expect(found("nothing like it")).toEqual([]);
  });
});

describe("people", () => {
  it("tidies what was typed and reads a list of names", () => {
    expect(tidyPeople([{ name: "  A  B ", role: " ", phone: "12" }, { name: "" }, { name: "", email: "x@y.in" }])).toEqual([
      { name: "A B", phone: "12" },
      { name: "x@y.in", email: "x@y.in" },
    ]);
    expect(readNames("Anil, Meena; Ravi\n\nSunil")).toEqual([{ name: "Anil" }, { name: "Meena" }, { name: "Ravi" }, { name: "Sunil" }]);
  });

  it("lists each person once with everything known about them", () => {
    const list = [
      entry("2026-12-01", "a", { contacts: [{ name: "Anil", phone: "1" }], updatedAt: "2026-12-01T00:00:00Z" }),
      entry("2026-12-02", "b", { attendees: [{ name: "anil", role: "Director" }], updatedAt: "2026-12-02T00:00:00Z" }),
    ];
    expect(directory(list)).toEqual([{ name: "anil", phone: "1", role: "Director" }]);
  });
});
