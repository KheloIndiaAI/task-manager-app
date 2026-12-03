import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlignTable,
  VerticalMergeType,
  WidthType,
  HeightRule,
  type IBorderOptions,
} from "docx";
import {
  SHEET,
  SHEET_COLOR,
  subjectRuns,
  UNSCHEDULED_HEADING,
  unscheduledText,
  whenSize,
  type EngagementSheet,
  type SheetDay,
  type SheetRun,
} from "./engagement-sheet";

const FONT = "Calibri";
const PAGE = { width: 11906, height: 16838, marginX: 813, marginY: 720 };
const twips = (points: number) => Math.round(points * 20);
const hex = (color: string) => color.slice(1);

const NONE: IBorderOptions = { style: BorderStyle.NIL };
const line = (color: string): IBorderOptions => ({ style: BorderStyle.SINGLE, size: 6, color: hex(color) });
const COLUMN_LINE = line(SHEET_COLOR.columnLine);
const ROW_LINE = line(SHEET_COLOR.rowLine);
const VENUE_LINE = line(SHEET_COLOR.venueLine);

const shading = (color: string) => ({ type: ShadingType.CLEAR, color: "auto", fill: hex(color) });
const width = (column: number) => ({ size: twips(SHEET.columns[column]), type: WidthType.DXA });

interface TextOptions {
  center?: boolean;
  keepNext?: boolean;
  before?: number;
  after?: number;
}

function text(runs: SheetRun[], size: number, options: TextOptions = {}): Paragraph {
  return new Paragraph({
    alignment: options.center ? AlignmentType.CENTER : AlignmentType.LEFT,
    keepNext: options.keepNext,
    spacing: { before: twips(options.before ?? 0), after: twips(options.after ?? 0) },
    children: runs.map(
      (run) => new TextRun({ text: run.text, color: hex(run.color), bold: true, font: FONT, size: size * 2 })
    ),
  });
}

function headerRow(): TableRow {
  return new TableRow({
    tableHeader: true,
    cantSplit: true,
    height: { value: twips(SHEET.headerHeight), rule: HeightRule.ATLEAST },
    children: SHEET.headings.map(
      (heading, column) =>
        new TableCell({
          width: width(column),
          verticalAlign: VerticalAlignTable.CENTER,
          shading: shading(SHEET_COLOR.header),
          borders: { top: COLUMN_LINE, left: COLUMN_LINE, right: COLUMN_LINE, bottom: ROW_LINE },
          children: [text([{ text: heading, color: "#ffffff" }], SHEET.headingSize, { center: true, keepNext: true })],
        })
    ),
  });
}

function dayRows(day: SheetDay): TableRow[] {
  return day.lines.map((item, index) => {
    const first = index === 0;
    const last = index === day.lines.length - 1;
    const keepNext = !last;
    // Paragraph spacing, because Word miscolours the side borders next to a cell's own top margin.
    const spaced = { keepNext, before: first ? SHEET.cellTop : 0, after: last ? SHEET.cellBottom : 0 };
    const margins = {
      marginUnitType: WidthType.DXA,
      top: 0,
      bottom: 0,
      left: twips(SHEET.cellLeft),
      right: twips(SHEET.cellRight),
    };
    const cell = { shading: shading(day.fill), margins };
    const borders = {
      top: first ? ROW_LINE : NONE,
      bottom: last ? ROW_LINE : NONE,
      left: COLUMN_LINE,
      right: COLUMN_LINE,
    };
    // A venue that covers several lines is one merged cell, so its borders belong to the whole block.
    const merged = !item.venue;
    const venueEnd = index + (item.venue?.span ?? 1) === day.lines.length;

    const when: SheetRun[] = [];
    if (item.date) when.push({ text: item.date, color: SHEET_COLOR.date });
    if (item.time) when.push({ text: item.date ? ` ${item.time}` : item.time, color: SHEET_COLOR.time });

    return new TableRow({
      cantSplit: true,
      children: [
        new TableCell({ ...cell, width: width(0), borders, children: [text(when, whenSize(item), spaced)] }),
        new TableCell({
          ...cell,
          width: width(1),
          borders: { ...borders, right: VENUE_LINE },
          children: [text(item.entry ? subjectRuns(item.entry) : [], SHEET.entrySize, spaced)],
        }),
        new TableCell({
          ...cell,
          margins: { ...margins, left: twips(1.5), right: twips(1.5) },
          width: width(2),
          verticalAlign: VerticalAlignTable.CENTER,
          verticalMerge: merged ? VerticalMergeType.CONTINUE : VerticalMergeType.RESTART,
          borders: {
            top: first ? VENUE_LINE : NONE,
            bottom: last || (!merged && venueEnd) ? VENUE_LINE : NONE,
            left: VENUE_LINE,
            right: VENUE_LINE,
          },
          children: [
            text(item.venue?.text ? [{ text: item.venue.text, color: SHEET_COLOR.venue }] : [], SHEET.smallSize, {
              center: true,
              keepNext,
            }),
          ],
        }),
      ],
    });
  });
}

export async function engagementDocx(sheet: EngagementSheet): Promise<Uint8Array<ArrayBuffer>> {
  const total = SHEET.columns.reduce((sum, column) => sum + column, 0);
  const note = (value: string) =>
    new Paragraph({
      shading: shading(SHEET_COLOR.shaded),
      spacing: { before: 0, after: 0 },
      children: [new TextRun({ text: value, color: hex(SHEET_COLOR.remark), bold: true, font: FONT, size: SHEET.smallSize * 2 })],
    });

  const doc = new Document({
    title: "Engagement",
    creator: "Engage",
    styles: { default: { document: { run: { font: FONT, size: SHEET.entrySize * 2, bold: true } } } },
    sections: [
      {
        properties: {
          page: {
            size: { width: PAGE.width, height: PAGE.height },
            margin: { top: PAGE.marginY, bottom: PAGE.marginY, left: PAGE.marginX, right: PAGE.marginX },
          },
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: twips(8) },
            children: [
              new TextRun({ text: "ENGAGEMENT", color: hex(SHEET_COLOR.header), bold: true, font: FONT, size: SHEET.headingSize * 2 }),
            ],
          }),
          ...(sheet.days.length > 0
            ? [
                new Table({
                  layout: TableLayoutType.FIXED,
                  width: { size: twips(total), type: WidthType.DXA },
                  columnWidths: SHEET.columns.map(twips),
                  rows: [headerRow(), ...sheet.days.flatMap(dayRows)],
                }),
              ]
            : []),
          ...(sheet.unscheduled.length > 0
            ? [
                new Paragraph({ spacing: { before: 0, after: 0 }, children: [] }),
                note(UNSCHEDULED_HEADING),
                ...sheet.unscheduled.map((entry) => note(unscheduledText(entry))),
              ]
            : []),
        ],
      },
    ],
  });
  return new Uint8Array(await Packer.toArrayBuffer(doc));
}
