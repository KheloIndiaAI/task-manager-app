import {
  AlignmentType,
  BorderStyle,
  Document,
  HeightRule,
  Packer,
  Paragraph,
  ShadingType,
  Tab,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TabStopType,
  TextRun,
  VerticalAlignTable,
  VerticalMergeType,
  WidthType,
  type IBorderOptions,
} from "docx";
import {
  columnWidths,
  resolveCell,
  SHEET,
  SHEET_COLOR,
  whenRuns,
  type EngagementSheet,
  type ResolvedRun,
  type SheetCell,
  type SheetDay,
} from "./engagement-sheet";

const PAGE = { width: 11906, height: 16838, marginX: 813, marginY: 720 };
const TOTAL = SHEET.columns.reduce((sum, column) => sum + column, 0);
const twips = (points: number) => Math.round(points * 20);
const hex = (color: string) => color.slice(1);

const NONE: IBorderOptions = { style: BorderStyle.NIL };
const line = (color: string): IBorderOptions => ({ style: BorderStyle.SINGLE, size: 6, color: hex(color) });
const COLUMN_LINE = line(SHEET_COLOR.columnLine);
const ROW_LINE = line(SHEET_COLOR.rowLine);
const VENUE_LINE = line(SHEET_COLOR.venueLine);

const shading = (color: string) => ({ type: ShadingType.CLEAR, color: "auto", fill: hex(color) });
/** The width of some of the columns, as they are for dates and times of this scale. */
const width = (when: number, ...columns: number[]) => ({
  size: twips(columns.reduce((sum, column) => sum + columnWidths(when)[column], 0)),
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

const textRuns = (runs: ResolvedRun[]) =>
  runs.map(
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
  );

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
        children: textRuns(runs),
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
          width: width(sheet.scale.page.when, column),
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
        new TableCell({ ...cell, width: width(day.scale.when, 0), borders, children: paragraphs(whenRuns(item), small, spaced) }),
        new TableCell({
          ...cell,
          width: width(day.scale.when, 1),
          borders: { ...borders, right: VENUE_LINE },
          // The blank line between two of today's entries is an empty line of the size of their text.
          children: item.subject ? cellParagraphs(item.subject, spaced) : paragraphs([], item.gap?.fit ?? small, spaced),
        }),
        new TableCell({
          ...cell,
          margins: VENUE_SIDES,
          width: width(day.scale.when, 2),
          verticalAlign: VerticalAlignTable.TOP,
          verticalMerge: merged ? VerticalMergeType.CONTINUE : VerticalMergeType.RESTART,
          borders: {
            top: first ? VENUE_LINE : NONE,
            bottom: last || (!merged && venueEnd) ? VENUE_LINE : NONE,
            left: VENUE_LINE,
            right: VENUE_LINE,
          },
          // The same space above as the meeting beside it has, so that the two start level.
          children: venue ? cellParagraphs(venue, { keepNext, before: spaced.before }) : paragraphs([], small, { keepNext }),
        }),
      ],
    });
  });
}

/**
 * Two footer notes share a line, the second one at a tab against the right edge, the way it is done by
 * hand in Word. Ones typed on several lines go one under the other instead.
 */
function noteParagraphs(cells: SheetCell[], spacing: Spacing): Paragraph[] {
  const [left, right] = cells.map(resolveCell);
  if (!right || left.length !== 1 || right.length !== 1) {
    return paragraphs([...left, ...(right ?? [])], cells[0].base.fit, spacing);
  }
  return [
    new Paragraph({
      keepNext: spacing.keepNext,
      spacing: { before: twips(spacing.before ?? 0), after: twips(spacing.after ?? 0) },
      tabStops: [{ type: TabStopType.RIGHT, position: twips(TOTAL - SHEET.cellLeft - SHEET.cellRight) }],
      run: { size: cells[0].base.fit * 2 },
      children: [...textRuns(left[0].runs), new TextRun({ children: [new Tab()] }), ...textRuns(right[0].runs)],
    }),
  ];
}

/** Footer lines, entries waiting for a date and footer notes, in a grey box under the table. */
function boxRows({ box, scale }: EngagementSheet): TableRow[] {
  if (!box) return [];
  const cell = { shading: shading(SHEET_COLOR.box) };
  const last = box.rows.length - 1;
  return box.rows.map((row, index) => {
    const spaced = {
      keepNext: index < last,
      before: index === 0 ? SHEET.boxTop * scale.box.space : 0,
      after: index === last ? SHEET.boxBottom * scale.box.space : 0,
    };
    const borders = (left: boolean, right: boolean) => ({
      top: index === 0 ? ROW_LINE : NONE,
      bottom: index === last ? ROW_LINE : NONE,
      left: left ? ROW_LINE : NONE,
      right: right ? ROW_LINE : NONE,
    });
    const across = (children: Paragraph[]) => [
      new TableCell({ ...cell, columnSpan: 3, width: width(scale.box.when, 0, 1, 2), margins: TEXT_SIDES, borders: borders(true, true), children }),
    ];
    const children =
      row.kind === "wide"
        ? across(cellParagraphs(row.cell, spaced))
        : row.kind === "notes"
          ? across(noteParagraphs(row.cells, spaced))
          : [
              new TableCell({
                ...cell,
                columnSpan: 2,
                width: width(scale.box.when, 0, 1),
                margins: TEXT_SIDES,
                borders: borders(true, false),
                children: cellParagraphs(row.subject, spaced),
              }),
              new TableCell({
                ...cell,
                width: width(scale.box.when, 2),
                margins: VENUE_SIDES,
                borders: borders(false, true),
                children: cellParagraphs(row.venue, spaced),
              }),
            ];
    return new TableRow({ cantSplit: true, children });
  });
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
            width: width(sheet.scale.page.when, 0, 1, 2),
            columnWidths: columnWidths(sheet.scale.page.when).map(twips),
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
