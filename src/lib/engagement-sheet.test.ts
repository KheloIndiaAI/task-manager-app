import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { engagementDocx } from "./engagement-docx";
import { blankEngagement } from "./engagement-logic";
import { engagementPdf } from "./engagement-pdf";
import { buildDays, buildSheet, SHEET_COLOR, subjectRuns } from "./engagement-sheet";
import type { Engagement } from "./types";

let count = 0;
const entry = (date: string | null, time: string | null, subject: string, venue = ""): Engagement => ({
  ...blankEngagement(subject),
  id: String(++count),
  date,
  time,
  venue,
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
});

describe("buildDays", () => {
  it("puts the date on its own line above timed entries", () => {
    const [day] = buildDays([entry("2026-12-09", "03:00 PM", "A"), entry("2026-12-09", "04:00 PM", "B")]);
    expect(day.lines.map((line) => [line.date, line.time, line.entry?.subject])).toEqual([
      ["09.12.2026 (Wed)", null, undefined],
      [null, "03:00 PM", "A"],
      [null, "04:00 PM", "B"],
    ]);
  });

  it("keeps an untimed entry, or a lone short time, on the date's line", () => {
    expect(buildDays([entry("2026-12-14", null, "A")])[0].lines).toHaveLength(1);
    expect(buildDays([entry("2026-12-08", "9 AM", "A")])[0].lines).toHaveLength(1);
    expect(buildDays([entry("2026-12-03", "05:00 PM", "A")])[0].lines).toHaveLength(2);
  });

  it("shades weekends and Fridays", () => {
    const fill = (date: string) => buildDays([entry(date, null, "A")])[0].fill;
    expect(["2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07"].map(fill)).toEqual([
      SHEET_COLOR.shaded,
      SHEET_COLOR.weekend,
      SHEET_COLOR.weekend,
      SHEET_COLOR.plain,
    ]);
  });

  it("merges a venue shared by neighbouring entries, and one shared by the whole day", () => {
    const date = "2026-12-04";
    const venues = (list: Engagement[]) => buildDays(list)[0].lines.map((line) => line.venue);
    expect(venues([entry(date, "10:00 AM", "A", "Hall"), entry(date, "11:00 AM", "B", "Hall"), entry(date, "02:00 PM", "C", "VC")])).toEqual([
      { text: "", span: 1 },
      { text: "Hall", span: 2 },
      null,
      { text: "VC", span: 1 },
    ]);
    expect(venues([entry(date, "10:00 AM", "A", "VC"), entry(date, "11:00 AM", "B", "VC")])).toEqual([
      { text: "VC", span: 3 },
      null,
      null,
    ]);
  });
});

describe("subjectRuns", () => {
  it("sets only attendance remarks in black", () => {
    expect(subjectRuns({ subject: "Review ( Director Sir Will Attend)", tone: "normal" })).toEqual([
      { text: "Review ", color: "#2f5496" },
      { text: "( Director Sir Will Attend)", color: "#000000" },
    ]);
    expect(subjectRuns({ subject: "Flight ( Terminal - 3 Delhi)", tone: "travel" })).toEqual([
      { text: "Flight ( Terminal - 3 Delhi)", color: "#ff0000" },
    ]);
  });
});

describe("exports", () => {
  const list = [
    entry("2026-12-01", "09:00 AM", "Already over"),
    entry("2026-12-04", "10:00 AM", "Review & plan <draft>", "VC"),
    entry("2026-12-05", "11:00 AM", "खेल मंत्रालय बैठक", "दिल्ली"),
    entry(null, null, "Call with the High Commission"),
  ];
  const sheet = buildSheet(list, "2026-12-03", 0);

  it("leaves out past entries and lists unscheduled ones apart", () => {
    expect(sheet.days.map((day) => day.date)).toEqual(["2026-12-04", "2026-12-05"]);
    expect(sheet.unscheduled.map((item) => item.subject)).toEqual(["Call with the High Commission"]);
  });

  it("writes a Word document holding the upcoming entries", async () => {
    const xml = readZipEntry(Buffer.from(await engagementDocx(sheet)), "word/document.xml");
    expect(xml).toContain("Review &amp; plan &lt;draft&gt;");
    expect(xml).toContain("खेल मंत्रालय बैठक");
    expect(xml).toContain("Call with the High Commission");
    expect(xml).not.toContain("Already over");
  });

  it("writes a PDF, adding pages for long schedules and very long days", async () => {
    const pages = async (entries: Engagement[]) => {
      const pdf = Buffer.from(await engagementPdf(buildSheet(entries, "2026-12-03", 0))).toString("latin1");
      expect(pdf.startsWith("%PDF-")).toBe(true);
      return pdf.match(/\/Type \/Page\b/g)?.length;
    };
    expect(await pages([])).toBe(1);
    expect(await pages(list)).toBe(1);
    const long = "word ".repeat(40).trim();
    expect(await pages(Array.from({ length: 30 }, () => entry("2026-12-04", "10:00 AM", long)))).toBeGreaterThan(1);
    expect(await pages([entry("2026-12-04", "10:00 AM", "x".repeat(200), "y".repeat(200))])).toBe(1);
  });
});

function readZipEntry(zip: Buffer, name: string): string {
  let at = zip.readUInt32LE(zip.lastIndexOf(Buffer.from("PK\x05\x06", "latin1")) + 16);
  while (zip.readUInt32LE(at) === 0x02014b50) {
    const nameLength = zip.readUInt16LE(at + 28);
    if (zip.toString("utf8", at + 46, at + 46 + nameLength) === name) {
      const local = zip.readUInt32LE(at + 42);
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      return inflateRawSync(zip.subarray(start, start + zip.readUInt32LE(at + 20))).toString("utf8");
    }
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  throw new Error(`${name} not found`);
}
