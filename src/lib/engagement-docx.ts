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
const line = (color: string, eighths = 6): IBorderOptions => ({ style: BorderStyle.SINGLE, size: eighths, color: hex(color) });
const HAIRLINE = line(SHEET_COLOR.hairline, 4);
const HEAD_LINE = line(SHEET_COLOR.headLine);
const NO_BORDERS = { top: NONE, bottom: NONE, left: NONE, right: NONE };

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
const VENUE_SIDES = sides(SHEET.venueSide, SHEET.cellRight);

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
        strike: run.strike || undefined,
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
          verticalAlign: VerticalAlignTable.BOTTOM,
          margins: column === 2 ? VENUE_SIDES : TEXT_SIDES,
          borders: { ...NO_BORDERS, bottom: HEAD_LINE },
          children: cellParagraphs(heading, { keepNext: true, after: 3 }),
        })
    ),
  });
}

/** White space above a day's band, or above the box under the table. */
const spacer = (height: number) =>
  new TableRow({
    cantSplit: true,
    height: { value: Math.max(1, twips(height)), rule: HeightRule.EXACT },
    children: [
      new TableCell({
        columnSpan: 3,
        borders: NO_BORDERS,
        margins: sides(0, 0),
        children: [new Paragraph({ keepNext: true, spacing: { before: 0, after: 0, line: 20, lineRule: "exact" }, run: { size: 2 }, children: [] })],
      }),
    ],
  });

function dayRows(day: SheetDay): TableRow[] {
  const { space, when } = day.scale;
  let firstMeeting = true;
  const rows = day.lines.map((item, index) => {
    const last = index === day.lines.length - 1;
    const keepNext = !last;
    if (item.date) {
      firstMeeting = true;
      return new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            columnSpan: 3,
            width: width(when, 0, 1, 2),
            shading: shading(day.fill),
            margins: TEXT_SIDES,
            borders: NO_BORDERS,
            children: cellParagraphs(item.date, { keepNext: true, before: SHEET.bandTop * space, after: SHEET.bandBottom * space }),
          }),
        ],
      });
    }
    const spaced = { keepNext, before: SHEET.rowTop * space, after: SHEET.rowBottom * space };
    const borders = { ...NO_BORDERS, top: firstMeeting ? NONE : HAIRLINE };
    firstMeeting = false;
    const small = item.subject?.base.fit ?? SHEET.entrySize;
    const venue = item.venue?.cell;
    return new TableRow({
      cantSplit: true,
      children: [
        new TableCell({ width: width(when, 0), margins: TEXT_SIDES, borders, children: paragraphs(whenRuns(item), small, spaced) }),
        new TableCell({
          width: width(when, 1),
          margins: TEXT_SIDES,
          borders,
          children: item.subject ? cellParagraphs(item.subject, spaced) : paragraphs([], small, spaced),
        }),
        new TableCell({
          width: width(when, 2),
          margins: VENUE_SIDES,
          borders: { ...borders, left: HAIRLINE },
          children: venue ? cellParagraphs(venue, spaced) : paragraphs([], small, spaced),
        }),
      ],
    });
  });
  return [spacer(SHEET.dayGap * space), ...rows];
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

/** Footer lines, entries waiting for a date and footer notes, in a box with a navy bar down its left side. */
function boxRows({ box, scale }: EngagementSheet): TableRow[] {
  if (!box) return [];
  const { space, when } = scale.box;
  const last = box.rows.length - 1;
  const BAR: IBorderOptions = { style: BorderStyle.SINGLE, size: Math.round(SHEET.boxBar * 8), color: hex(SHEET_COLOR.header) };
  const BOX_LINE = line(SHEET_COLOR.hairline);
  const inset = sides(SHEET.boxBar + 8 - SHEET.boxBar, SHEET.cellRight);
  const rows = box.rows.map((row, index) => {
    const spaced = {
      keepNext: index < last,
      before: (index === 0 ? SHEET.boxTop * space : 0) + space,
      after: (index === last ? SHEET.boxBottom * space : 0) + space,
    };
    const borders = (left: boolean, right: boolean) => ({
      top: index === 0 ? BOX_LINE : NONE,
      bottom: index === last ? BOX_LINE : NONE,
      left: left ? BAR : NONE,
      right: right ? BOX_LINE : NONE,
    });
    const across = (children: Paragraph[]) => [
      new TableCell({ columnSpan: 3, width: width(when, 0, 1, 2), margins: inset, borders: borders(true, true), children }),
    ];
    const children =
      row.kind === "wide"
        ? across(cellParagraphs(row.cell, spaced))
        : row.kind === "notes"
          ? across(noteParagraphs(row.cells, spaced))
          : [
              new TableCell({
                columnSpan: 2,
                width: width(when, 0, 1),
                margins: inset,
                borders: borders(true, false),
                children: cellParagraphs(row.subject, spaced),
              }),
              new TableCell({
                width: width(when, 2),
                margins: VENUE_SIDES,
                borders: borders(false, true),
                children: cellParagraphs(row.venue, spaced),
              }),
            ];
    return new TableRow({ cantSplit: true, children });
  });
  return [spacer(SHEET.boxGap * space), ...rows];
}

/** The title on the left and when the sheet was last updated on the right, over a navy rule. */
function titleParagraph(sheet: EngagementSheet): Paragraph {
  const [title] = resolveCell(sheet.title);
  const stamp = sheet.stamp ? resolveCell(sheet.stamp)[0] : null;
  return new Paragraph({
    keepNext: true,
    spacing: { before: 0, after: twips(SHEET.titleGap * sheet.scale.page.space) },
    border: { bottom: { style: BorderStyle.SINGLE, size: Math.round(SHEET.titleRule * 8), color: hex(SHEET_COLOR.header), space: 2 } },
    tabStops: [{ type: TabStopType.RIGHT, position: twips(TOTAL) }],
    run: { size: SHEET.titleSize * 2 },
    children: [
      ...textRuns(title?.runs ?? []),
      ...(stamp ? [new TextRun({ children: [new Tab()] }), ...textRuns(stamp.runs)] : []),
    ],
  });
}

export async function engagementDocx(sheet: EngagementSheet): Promise<Uint8Array<ArrayBuffer>> {
  const doc = new Document({
    title: "Engagement",
    creator: "Engage",
    styles: { default: { document: { run: { font: "Calibri", size: SHEET.entrySize * 2 } } } },
    sections: [
      {
        properties: {
          page: {
            size: { width: PAGE.width, height: PAGE.height },
            margin: { top: PAGE.marginY, bottom: PAGE.marginY, left: PAGE.marginX, right: PAGE.marginX },
          },
        },
        children: [
          titleParagraph(sheet),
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
