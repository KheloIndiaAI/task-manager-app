import { inflateRawSync, inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { engagementDocx } from "./engagement-docx";
import { blankEngagement } from "./engagement-logic";
import { engagementPdf, fitSheetForFile } from "./engagement-pdf";
import {
  assembleSheet,
  buildDay,
  halfPoints,
  EMPTY_FORMAT,
  isFooterNote,
  SHEET_COLOR,
  sheetContent,
  subjectText,
  type SheetCell,
} from "./engagement-sheet";
import { plainText } from "./rich-text";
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

const words = (cell: SheetCell | null | undefined) => cell && plainText(cell.text);

describe("buildDay", () => {
  it("puts the date on its own line above timed entries", () => {
    const day = buildDay("2026-12-09", [entry("2026-12-09", "03:00 PM", "A"), entry("2026-12-09", "04:00 PM", "B")]);
    expect(day.lines.map((line) => [words(line.date), words(line.time), words(line.subject)])).toEqual([
      ["09.12.2026 (Wed)", null, null],
      [null, "03:00 PM", "A"],
      [null, "04:00 PM", "B"],
    ]);
  });

  it("keeps an untimed entry, or a lone short time, on the date's line", () => {
    const lines = (time: string | null) => buildDay("2026-12-14", [entry("2026-12-14", time, "A")]).lines;
    expect(lines(null)).toHaveLength(1);
    expect(lines("9 AM")).toHaveLength(1);
    expect(lines("05:00 PM")).toHaveLength(2);
  });

  it("shades weekends and Fridays, unless a colour was picked", () => {
    const fill = (date: string) => buildDay(date, [entry(date, null, "A")]).fill;
    expect(buildDay("2026-12-05", [entry("2026-12-05", null, "A")], { cells: {}, fills: { "2026-12-05": "#ffff00" } }).fill).toBe(
      "#ffff00"
    );
    expect(["2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07"].map(fill)).toEqual([
      SHEET_COLOR.shaded,
      SHEET_COLOR.weekend,
      SHEET_COLOR.weekend,
      SHEET_COLOR.plain,
    ]);
  });

  it("merges a venue shared by neighbouring entries, and one shared by the whole day", () => {
    const date = "2026-12-04";
    const venues = (list: Engagement[]) =>
      buildDay(date, list).lines.map(({ venue }) => venue && [words(venue.cell), venue.span]);
    expect(venues([entry(date, "10:00 AM", "A", "Hall"), entry(date, "11:00 AM", "B", "Hall"), entry(date, "02:00 PM", "C", "VC")])).toEqual([
      [null, 1],
      ["Hall", 2],
      null,
      ["VC", 1],
    ]);
    expect(venues([entry(date, "10:00 AM", "A", "VC"), entry(date, "11:00 AM", "B", "VC")])).toEqual([["VC", 3], null, null]);
    // Empty venues stay apart, so that typing in one fills in only its own entry.
    expect(venues([entry(date, "10:00 AM", "A"), entry(date, "11:00 AM", "B")])).toEqual([[null, 1], ["", 1], ["", 1]]);
  });

  it("drops saved formatting once the words have changed elsewhere", () => {
    const item = { ...entry("2026-12-14", null, "Budget review"), format: { subject: [{ runs: [{ text: "Budget  review", color: "#ff0000" }] }] } };
    const run = (value: Engagement) => buildDay("2026-12-14", [value]).lines[0].subject?.text[0].runs[0];
    expect(run(item)?.color).toBe("#ff0000");
    expect(run({ ...item, subject: "Budget meeting" })).toEqual({ text: "Budget meeting" });
  });
});

describe("today's entries", () => {
  const date = "2026-12-07";
  const day = (list: Engagement[]) => assembleSheet(sheetContent(list, EMPTY_FORMAT, date, 0)).days[0];

  it("have a blank line between each of them, and other days don't", () => {
    const list = [entry(date, "11:00 AM", "A", "SAI"), entry(date, "04:00 PM", "B", "SAI"), entry(date, "04:00 PM", "C", "SAI")];
    const lines = day(list).lines;
    expect(lines.map((line) => (line.gap ? "gap" : (words(line.subject) ?? "date")))).toEqual(["date", "A", "gap", "B", "gap", "C"]);
    // A venue shared by all of them covers the blank lines too, as one cell.
    expect(lines[0].venue).toMatchObject({ span: 6 });
    expect(assembleSheet(sheetContent(list, EMPTY_FORMAT, "2026-12-06", 0)).days[0].lines.some((line) => line.gap)).toBe(false);
  });

  it("give the blank line between two venues a cell of its own", () => {
    const lines = day([entry(date, "11:00 AM", "A", "SAI"), entry(date, "04:00 PM", "B", "SAI"), entry(date, "05:00 PM", "C", "VC")]).lines;
    expect(lines.map(({ venue }) => venue && [words(venue.cell), venue.span])).toEqual([
      [null, 1],
      ["SAI", 3],
      null,
      null,
      [null, 1],
      ["VC", 1],
    ]);
  });
});

describe("a stretch of days", () => {
  const visit = { ...entry("2026-12-26", null, "Study visit of committee on estimates", "Bengaluru"), endDate: "2026-12-30" };

  it("is one row, labelled with its first and last day, after the single day it starts on", () => {
    const content = sheetContent([visit, entry("2026-12-26", "10:00 AM", "Review")], EMPTY_FORMAT, "2026-12-20", 0);
    const sheet = assembleSheet(content);
    expect(sheet.days.map((item) => item.key)).toEqual(["2026-12-26", "2026-12-26..2026-12-30"]);
    expect(sheet.days[1].lines[0].date?.text.map((line) => line.runs[0].text)).toEqual(["26.12.2026 (Sat) to", "30.12.2026 (Wed)"]);
  });

  it("stays on the sheet until its last day is over", () => {
    const shown = (today: string) => sheetContent([visit], EMPTY_FORMAT, today, 23 * 60).days.length;
    expect([shown("2026-12-28"), shown("2026-12-30"), shown("2026-12-31")]).toEqual([1, 1, 0]);
  });
});

describe("the footer", () => {
  const footer = (subject: string) => ({ ...entry(null, null, subject), footer: true });

  it("tells notes that start with a date from other lines", () => {
    expect(["26 to 30 Dec- Study visit", "22 Jan - Conclave", "Jan 22: Conclave", "5th-8th January tour", "12.01.2027 call"].every(isFooterNote)).toBe(true);
    expect(["Meeting to be Scheduled with - J&K Principal Secy", "May I join", "2 meetings left", "10 AM call"].some(isFooterNote)).toBe(false);
  });

  it("puts lines across the box, then entries waiting for a date, then dated notes two to a row", () => {
    const sheet = assembleSheet(
      sheetContent(
        [
          footer("26 to 30 Dec- Study visit of committee on estimates to Bengaluru"),
          footer("Meeting to be Scheduled with - J&K Principal Secy : Postponed"),
          footer("22 Jan - Rodic Infra AI Conclave"),
          entry(null, null, "Call with the High Commission"),
        ],
        EMPTY_FORMAT,
        "2026-12-03",
        0
      )
    );
    const rows = sheet.box!.rows;
    expect(rows.map((row) => row.kind)).toEqual(["wide", "wide", "entry", "notes"]);
    const [line, , , notes] = rows;
    expect(line.kind === "wide" && [words(line.cell), line.cell.base.color, line.cell.base.size]).toEqual([
      "Meeting to be Scheduled with - J&K Principal Secy : Postponed",
      SHEET_COLOR.remark,
      11,
    ]);
    expect(notes.kind === "notes" && notes.cells.map((cell) => [words(cell), cell.base.align, cell.base.color])).toEqual([
      ["26 to 30 Dec- Study visit of committee on estimates to Bengaluru", "left", SHEET_COLOR.note],
      ["22 Jan - Rodic Infra AI Conclave", "right", SHEET_COLOR.note],
    ]);
    // Footer lines never land among the days.
    expect(sheet.days).toEqual([]);
  });
});

describe("the same meeting listed twice", () => {
  it("is shown once", () => {
    const list = [
      entry("2026-12-09", "04:00 PM", "Meeting with ED Finance", "Shastri Bhawan"),
      entry("2026-12-09", "4 PM", "meeting with ED  finance", "Shastri Bhawan"),
      entry("2026-12-09", "05:00 PM", "Meeting with ED Finance", "Shastri Bhawan"),
    ];
    expect(sheetContent(list, EMPTY_FORMAT, "2026-12-03", 0).days[0].entries.map((item) => item.time)).toEqual(["04:00 PM", "05:00 PM"]);
  });
});

describe("subjectText", () => {
  it("sets only attendance remarks in black", () => {
    expect(subjectText("Review ( Director Sir Will Attend)")).toEqual([
      { runs: [{ text: "Review " }, { text: "( Director Sir Will Attend)", color: "#000000" }] },
    ]);
    expect(subjectText("Flight ( Terminal - 3 Delhi)")).toEqual([{ runs: [{ text: "Flight ( Terminal - 3 Delhi)" }] }]);
  });
});

describe("exports", () => {
  const list = [
    entry("2026-12-01", "09:00 AM", "Already over"),
    entry("2026-12-04", "10:00 AM", "Review & plan <draft>", "VC"),
    entry("2026-12-05", "11:00 AM", "खेल मंत्रालय बैठक", "दिल्ली"),
    entry(null, null, "Call with the High Commission"),
  ];
  const build = (entries: Engagement[]) => fitSheetForFile(sheetContent(entries, EMPTY_FORMAT, "2026-12-03", 0));
  const sheet = build(list);

  it("leaves out past entries and lists unscheduled ones apart", () => {
    expect(sheet.days.map((day) => day.date)).toEqual(["2026-12-04", "2026-12-05"]);
    expect(sheet.box?.rows.map((row) => (row.kind === "entry" ? words(row.subject) : row.kind))).toEqual([
      "wide",
      "Call with the High Commission",
    ]);
  });

  it("puts the footer and today's blank lines into Word and the PDF", async () => {
    const list = [
      entry("2026-12-03", "10:00 AM", "Today one"),
      entry("2026-12-03", "11:00 AM", "Today two"),
      { ...entry(null, null, "Meeting to be Scheduled with - J&K Principal Secy : Postponed"), footer: true },
      { ...entry(null, null, "26 to 30 Dec- Study visit of committee on estimates to Bengaluru"), footer: true },
      { ...entry(null, null, "22 Jan - Rodic Infra AI Conclave"), footer: true },
    ];
    const footerSheet = build(list);
    const xml = readZipEntry(Buffer.from(await engagementDocx(footerSheet)), "word/document.xml");
    expect(xml).toContain("J&amp;K Principal Secy");
    expect(xml).toContain("Rodic Infra AI Conclave");
    // The two notes share a line, the second at a tab against the right edge.
    expect(xml).toMatch(/J&amp;K Principal Secy : Postponed<\/w:t>/);
    expect(xml).toContain('<w:tab w:val="right"');
    const pdf = Buffer.from(await engagementPdf(footerSheet)).toString("latin1");
    expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(1);
  });

  it("writes a Word document holding the upcoming entries", async () => {
    const xml = readZipEntry(Buffer.from(await engagementDocx(sheet)), "word/document.xml");
    expect(xml).toContain("Review &amp; plan &lt;draft&gt;");
    expect(xml).toContain("खेल मंत्रालय बैठक");
    expect(xml).toContain("Call with the High Commission");
    expect(xml).not.toContain("Already over");
  });

  it("carries formatting into Word", async () => {
    const styled = {
      ...entry("2026-12-04", "10:00 AM", "Plan day"),
      format: {
        subject: [
          { align: "center" as const, runs: [{ text: "Plan", bold: false, italic: true, underline: true, font: "Arial" as const, size: 14 }] },
          { runs: [] },
          { runs: [{ text: "day", highlight: "#ffff00", color: "#38761d" }] },
        ],
      },
    };
    const built = build([styled]);
    // A size picked by hand grows with the rest of a sheet that has room to spare.
    const { manual } = built.days[0].lines.find((line) => line.subject)!.subject!.base;
    const xml = readZipEntry(Buffer.from(await engagementDocx(built)), "word/document.xml");
    const run = (text: string) => xml.match(new RegExp(`<w:r>(?:(?!</w:r>).)*>${text}</w:t></w:r>`))?.[0] ?? "";
    expect(run("Plan")).toContain('w:ascii="Arial"');
    expect(run("Plan")).toContain(`<w:sz w:val="${halfPoints(14 * manual) * 2}"/>`);
    expect(run("Plan")).toContain('<w:b w:val="false"/>');
    expect(run("Plan")).toContain("<w:i/>");
    expect(run("Plan")).toContain("<w:u ");
    expect(run("day")).toContain('w:fill="ffff00"');
    expect(run("day")).toContain('<w:color w:val="38761d"/>');
  });

  it("keeps the words in a PDF readable where letters are drawn joined", async () => {
    const pdf = Buffer.from(await engagementPdf(build([entry("2026-12-04", null, "Meeting")]))).toString("latin1");
    const codes = [...pdf.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)]
      .map(([, data]) => Buffer.from(data, "latin1"))
      .map((data) => (data[0] === 0x78 ? inflateSync(data).toString("latin1") : ""))
      .filter((text) => text.includes("begincmap"));
    expect(codes.join()).toContain("<00740069>");
  });

  it("writes a one-page PDF however long the schedule or a day gets", async () => {
    const pages = async (entries: Engagement[]) => {
      const pdf = Buffer.from(await engagementPdf(build(entries))).toString("latin1");
      expect(pdf.startsWith("%PDF-")).toBe(true);
      return pdf.match(/\/Type \/Page\b/g)?.length;
    };
    expect(await pages([])).toBe(1);
    expect(await pages(list)).toBe(1);
    const long = "word ".repeat(40).trim();
    // Each its own meeting, since the same one listed twice is shown once.
    expect(await pages(Array.from({ length: 30 }, (_, index) => entry("2026-12-04", "10:00 AM", `${long} ${index}`)))).toBe(1);
    expect(await pages(Array.from({ length: 60 }, (_, index) => entry(`2026-12-${10 + (index % 20)}`, "10:00 AM", `Review ${index}`)))).toBe(1);
    expect(await pages([entry("2026-12-04", "10:00 AM", "x".repeat(200), "y".repeat(200))])).toBe(1);
    // Past what any readable size can hold, it goes on to more pages rather than losing rows.
    expect(await pages(Array.from({ length: 300 }, (_, index) => entry("2026-12-04", "10:00 AM", `${long} ${index}`)))).toBeGreaterThan(1);
    // Several whole PDFs, so it needs longer than the default when the image tests run alongside.
  }, 30_000);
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
