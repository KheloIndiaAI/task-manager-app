import { describe, expect, it } from "vitest";
import { blankEngagement } from "./engagement-logic";
import { buildDay, EMPTY_FORMAT, subjectText } from "./engagement-sheet";
import { richText, type RichText } from "./rich-text";
import { resize } from "./rich-text";
import { editCell, editCells } from "./sheet-edit";
import type { Engagement } from "./types";

const entry = (id: string, time: string | null, patch: Partial<Engagement> = {}): Engagement => ({
  ...blankEngagement("Review"),
  id,
  date: "2026-12-14",
  time,
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
  ...patch,
});
const days = (...entries: Engagement[]) => [buildDay("2026-12-14", entries)];
const edit = (key: string, text: RichText, list = days(entry("a", "10:00 AM"))) => editCell(key, text, list, EMPTY_FORMAT);

describe("editCell", () => {
  it("keeps the words in the entry, and the layout only when there is any", () => {
    expect(edit("subject:a", richText("Budget  review "))).toEqual({
      change: { entries: [{ id: "a", patch: { subject: "Budget  review", format: { subject: null } } }] },
    });
    expect(edit("subject:a", subjectText("Review (Director Sir will attend)"))).toMatchObject({
      change: { entries: [{ patch: { format: { subject: null } } }] },
    });
    const lines: RichText = [{ runs: [{ text: "Budget" }] }, { runs: [] }, { runs: [{ text: "Room 2", color: "#ff0000" }] }];
    expect(edit("subject:a", lines)).toEqual({
      change: { entries: [{ id: "a", patch: { subject: "Budget Room 2", format: { subject: lines } } }] },
    });
  });

  it("gives a shared venue to every entry it covers, and refuses a row without a subject", () => {
    expect(edit("venue:a+b", richText("Hall"))).toEqual({
      change: {
        entries: ["a", "b"].map((id) => ({ id, patch: { venue: "Hall", format: { venue: null } } })),
      },
    });
    expect(edit("time:a", richText(""))).toEqual({
      change: { entries: [{ id: "a", patch: { time: null, format: { time: null } } }] },
    });
    expect(edit("subject:a", richText(" "))).toHaveProperty("error");
  });

  it("moves a day's entries when its date is changed, and keeps the weekday right", () => {
    const result = edit("day:2026-12-14", richText("15.12.2026 (Mon)", { color: "#38761d" }));
    expect(result).toEqual({
      change: {
        entries: [{ id: "a", patch: { date: "2026-12-15" } }],
        sheet: {
          cells: { "day:2026-12-14": null, "day:2026-12-15": richText("15.12.2026 (Tue)", { color: "#38761d" }) },
          fills: { "2026-12-14": null, "2026-12-15": null },
        },
      },
      message: "Moved 1 entry to 15.12.2026 (Tue)",
    });
    expect(edit("day:2026-12-14", richText("Monday"))).toHaveProperty("error");
    expect(edit("day:2026-12-14", richText("31.02.2026"))).toHaveProperty("error");
  });

  it("makes a stretch of days when a second date is typed, and a single day again when it is taken out", () => {
    expect(edit("day:2026-12-14", richText("14.12.2026 (Mon) to 16.12.2026"))).toEqual({
      change: {
        entries: [{ id: "a", patch: { endDate: "2026-12-16" } }],
        sheet: {
          cells: { "day:2026-12-14": null, "day:2026-12-14..2026-12-16": richText("14.12.2026 (Mon) to 16.12.2026") },
          fills: { "2026-12-14": null, "2026-12-14..2026-12-16": null },
        },
      },
      message: "Moved 1 entry to 14.12.2026 (Mon) to 16.12.2026 (Wed)",
    });
    const stretch = [buildDay("2026-12-14", [entry("a", null, { endDate: "2026-12-16" })])];
    expect(stretch[0].key).toBe("2026-12-14..2026-12-16");
    expect(edit("day:2026-12-14..2026-12-16", richText("15.12.2026 (Mon) to 17.12.2026 (Wed)"), stretch)).toMatchObject({
      change: {
        entries: [{ id: "a", patch: { date: "2026-12-15", endDate: "2026-12-17" } }],
        sheet: { cells: { "day:2026-12-15..2026-12-17": null } },
      },
    });
    expect(edit("day:2026-12-14..2026-12-16", richText("14.12.2026 (Mon)"), stretch)).toMatchObject({
      change: { entries: [{ id: "a", patch: { endDate: null } }], sheet: { cells: { "day:2026-12-14": null } } },
    });
  });

  it("takes a time typed beside or under the date as the first entry's time", () => {
    const untimed = days(entry("a", null));
    const typed: RichText[] = [
      [{ runs: [{ text: "14.12.2026 (Mon)" }] }, { runs: [{ text: "10:30 AM" }] }],
      richText("14.12.2026 (Mon) 10:30 AM"),
    ];
    for (const text of typed) {
      expect(edit("day:2026-12-14", text, untimed)).toEqual({
        change: {
          entries: [{ id: "a", patch: { time: "10:30 AM", format: { time: null } } }],
          sheet: { cells: { "day:2026-12-14": null } },
        },
      });
    }
    const holiday: RichText = [{ runs: [{ text: "14.12.2026 (Mon)" }] }, { runs: [{ text: "Holiday" }] }];
    expect(edit("day:2026-12-14", holiday, untimed)).toEqual({
      change: { entries: [], sheet: { cells: { "day:2026-12-14": holiday } } },
    });
  });

  it("restores the default for a heading put back to its own words", () => {
    expect(edit("title", richText("ENGAGEMENTS"))).toEqual({ change: { entries: [], sheet: { cells: { title: null } } } });
    expect(edit("title", richText("PROGRAMME"))).toMatchObject({ change: { sheet: { cells: { title: richText("PROGRAMME") } } } });
  });
});

describe("editCells", () => {
  it("formats several cells in one change", () => {
    const list = days(entry("a", "10:00 AM", { venue: "Hall" }));
    const line = list[0].lines[1];
    const change = editCells([line.time!, line.subject!], (text) => text.map(({ runs }) => ({ align: "center", runs })), list, EMPTY_FORMAT);
    expect(change.entries).toEqual([
      {
        id: "a",
        patch: {
          time: "10:00 AM",
          subject: "Review",
          format: {
            time: [{ align: "center", runs: [{ text: "10:00 AM" }] }],
            subject: [{ align: "center", runs: [{ text: "Review" }] }],
          },
        },
      },
    ]);
  });
});

describe("the size buttons", () => {
  it("step every run from its own size, so that a larger one stays larger", () => {
    const text = [{ runs: [{ text: "Call " }, { text: "today", size: 15.5 }] }];
    const sizes = (change: 1 | -1) => resize(text, (run) => run.size ?? 14, change)[0].runs.map((run) => run.size);
    expect(sizes(1)).toEqual([15, 16]);
    expect(sizes(-1)).toEqual([13, 15]);
  });
});
