import {
  AlignmentType,
  BorderStyle,
  Document,
  HeightRule,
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
  type IBorderOptions,
} from "docx";
import { resolveCell, SHEET, SHEET_COLOR, whenRuns, type EngagementSheet, type SheetCell, type SheetDay } from "./engagement-sheet";

const PAGE = { width: 11906, height: 16838, marginX: 813, marginY: 720 };
const twips = (points: number) => Math.round(points * 20);
const hex = (color: string) => color.slice(1);

const NONE: IBorderOptions = { style: BorderStyle.NIL };
const line = (color: string): IBorderOptions => ({ style: BorderStyle.SINGLE, size: 6, color: hex(color) });
const COLUMN_LINE = line(SHEET_COLOR.columnLine);
const ROW_LINE = line(SHEET_COLOR.rowLine);
const VENUE_LINE = line(SHEET_COLOR.venueLine);

const shading = (color: string) => ({ type: ShadingType.CLEAR, color: "auto", fill: hex(color) });
const width = (...columns: number[]) => ({
  size: twips(columns.reduce((sum, column) => sum + SHEET.columns[column], 0)),
  type: WidthType.DXA,
});
const sides = (left: number, right: number) => ({
  marginUnitType: WidthType.DXA,
  top: 0,
  bottom: 0,
  left: twips(left),
  right: twips(right),
});
const TEXT_SIDES = sides(SHEET.cellLeft, SHEET.cellRight);
const VENUE_SIDES = sides(SHEET.venueSide, SHEET.venueSide);

interface Spacing {
  keepNext?: boolean;
  before?: number;
  after?: number;
}

/** One paragraph for every line the text was typed on, and at least one, which Word needs in each cell. */
function paragraphs(lines: ReturnType<typeof resolveCell>, emptySize: number, spacing: Spacing = {}): Paragraph[] {
  const all = lines.length > 0 ? lines : [{ align: "left" as const, runs: [], emptySize }];
  return all.map(
    ({ align, runs, emptySize: size }, index) =>
      new Paragraph({
        alignment: { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT }[align],
        keepNext: spacing.keepNext,
        spacing: {
          before: index === 0 ? twips(spacing.before ?? 0) : 0,
          after: index === all.length - 1 ? twips(spacing.after ?? 0) : 0,
        },
        run: { size: (runs.at(-1)?.size ?? size) * 2 },
        children: runs.map(
          (run) =>
            new TextRun({
              text: run.text,
              color: hex(run.color),
              bold: run.bold,
              italics: run.italic,
              underline: run.underline ? {} : undefined,
              shading: run.highlight ? shading(run.highlight) : undefined,
              font: run.font,
              size: run.size * 2,
            })
        ),
      })
  );
}

const cellParagraphs = (cell: SheetCell, spacing?: Spacing) => paragraphs(resolveCell(cell), cell.base.fit, spacing);

function headerRow(sheet: EngagementSheet): TableRow {
  return new TableRow({
    tableHeader: true,
    cantSplit: true,
    height: { value: twips(SHEET.headerHeight * sheet.scale.page.space), rule: HeightRule.ATLEAST },
    children: sheet.headings.map(
      (heading, column) =>
        new TableCell({
          width: width(column),
          verticalAlign: VerticalAlignTable.CENTER,
          margins: sides(0, 0),
          shading: shading(SHEET_COLOR.header),
          borders: { top: COLUMN_LINE, left: COLUMN_LINE, right: COLUMN_LINE, bottom: ROW_LINE },
          children: cellParagraphs(heading, { keepNext: true }),
        })
    ),
  });
}

function dayRows(day: SheetDay): TableRow[] {
  const when = day.lines[0].date!.base.fit;
  const small = Math.min(...day.lines.map((item) => item.subject?.base.fit ?? when), when);
  return day.lines.map((item, index) => {
    const first = index === 0;
    const last = index === day.lines.length - 1;
    const keepNext = !last;
    // Paragraph spacing, because Word miscolours the side borders next to a cell's own top margin.
    const spaced = {
      keepNext,
      before: first ? SHEET.cellTop * day.scale.space : 0,
      after: last ? SHEET.cellBottom * day.scale.space : 0,
    };
    const cell = { shading: shading(day.fill), margins: TEXT_SIDES };
    const borders = {
      top: first ? ROW_LINE : NONE,
      bottom: last ? ROW_LINE : NONE,
      left: COLUMN_LINE,
      right: COLUMN_LINE,
    };
    // A venue that covers several lines is one merged cell, so its borders belong to the whole block.
    const merged = !item.venue;
    const venueEnd = index + (item.venue?.span ?? 1) === day.lines.length;
    const venue = item.venue?.cell;

    return new TableRow({
      cantSplit: true,
      children: [
        new TableCell({ ...cell, width: width(0), borders, children: paragraphs(whenRuns(item), small, spaced) }),
        new TableCell({
          ...cell,
          width: width(1),
          borders: { ...borders, right: VENUE_LINE },
          children: item.subject ? cellParagraphs(item.subject, spaced) : paragraphs([], small, spaced),
        }),
        new TableCell({
          ...cell,
          margins: VENUE_SIDES,
          width: width(2),
          verticalAlign: VerticalAlignTable.CENTER,
          verticalMerge: merged ? VerticalMergeType.CONTINUE : VerticalMergeType.RESTART,
          borders: {
            top: first ? VENUE_LINE : NONE,
            bottom: last || (!merged && venueEnd) ? VENUE_LINE : NONE,
            left: VENUE_LINE,
            right: VENUE_LINE,
          },
          children: venue ? cellParagraphs(venue, { keepNext }) : paragraphs([], small, { keepNext }),
        }),
      ],
    });
  });
}

function boxRows({ box, scale }: EngagementSheet): TableRow[] {
  if (!box) return [];
  const cell = { shading: shading(SHEET_COLOR.box) };
  const after = SHEET.boxBottom * scale.page.space;
  return [
    new TableRow({
      cantSplit: true,
      children: [
        new TableCell({
          ...cell,
          columnSpan: 3,
          width: width(0, 1, 2),
          margins: TEXT_SIDES,
          borders: { top: ROW_LINE, left: ROW_LINE, right: ROW_LINE, bottom: NONE },
          children: cellParagraphs(box.heading, { keepNext: true, before: SHEET.boxTop * scale.page.space }),
        }),
      ],
    }),
    ...box.rows.map((row, index) => {
      const last = index === box.rows.length - 1;
      const bottom = last ? ROW_LINE : NONE;
      const spaced = { keepNext: !last, after: last ? after : 0 };
      return new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            ...cell,
            columnSpan: 2,
            width: width(0, 1),
            margins: TEXT_SIDES,
            borders: { top: NONE, left: ROW_LINE, right: NONE, bottom },
            children: cellParagraphs(row.subject, spaced),
          }),
          new TableCell({
            ...cell,
            width: width(2),
            margins: VENUE_SIDES,
            borders: { top: NONE, left: NONE, right: ROW_LINE, bottom },
            children: cellParagraphs(row.venue, spaced),
          }),
        ],
      });
    }),
  ];
}

export async function engagementDocx(sheet: EngagementSheet): Promise<Uint8Array<ArrayBuffer>> {
  const doc = new Document({
    title: "Engagement",
    creator: "Engage",
    styles: { default: { document: { run: { font: "Calibri", size: SHEET.entrySize * 2, bold: true } } } },
    sections: [
      {
        properties: {
          page: {
            size: { width: PAGE.width, height: PAGE.height },
            margin: { top: PAGE.marginY, bottom: PAGE.marginY, left: PAGE.marginX, right: PAGE.marginX },
          },
        },
        children: [
          ...cellParagraphs(sheet.title, { after: SHEET.titleGap * sheet.scale.page.space }),
          new Table({
            layout: TableLayoutType.FIXED,
            width: width(0, 1, 2),
            columnWidths: SHEET.columns.map(twips),
            rows: [headerRow(sheet), ...sheet.days.flatMap(dayRows), ...boxRows(sheet)],
          }),
          // Word always adds a line after a table. Left at full size, it could start a second page.
          new Paragraph({ spacing: { before: 0, after: 0, line: 20, lineRule: "exact" }, run: { size: 2 }, children: [] }),
        ],
      },
    ],
  });
  return new Uint8Array(await Packer.toArrayBuffer(doc));
}
