import type { CSSProperties, ReactNode } from "react";
import { columnWidths, SHEET, SHEET_COLOR, type EngagementSheet, type SheetCell, type SheetDay } from "@/lib/engagement-sheet";
import { BOX_INSET, noteWidths } from "@/lib/sheet-layout";
import { measureByTable } from "@/lib/sheet-measure";
import { baseStyle, SheetText } from "./sheet-text";

const hairline = `1px solid ${SHEET_COLOR.hairline}`;

const points = (value: number) => `calc(var(--pt) * ${value})`;
const spaced = (value: number) => `calc(var(--pt) * var(--space) * ${value})`;
const textSides = { paddingLeft: points(SHEET.cellLeft), paddingRight: points(SHEET.cellRight) };
const venueSides = { paddingLeft: points(SHEET.venueSide), paddingRight: points(SHEET.cellRight) };
const fitSpace = (space: number) => ({ "--fit-space": space }) as CSSProperties;

/** Draws a cell. The one being edited is drawn differently from the rest. */
type DrawCell = (cell: SheetCell, className?: string) => ReactNode;

// Rows are too close together to hit with a finger, so a phone gets some room under each.
const TOUCH = "max-sm:pb-3";

/** The title on the left, when the sheet was last updated on the right, and a navy rule under them. */
export function SheetTitle({ sheet, draw }: { sheet: EngagementSheet; draw: DrawCell }) {
  return (
    <div
      data-cell={sheet.title.key}
      className="sheet-title flex items-end justify-between gap-3"
      style={{ ...fitSpace(sheet.scale.page.space), borderBottom: `${points(SHEET.titleRule)} solid ${SHEET_COLOR.header}` }}
    >
      <div className="min-w-0 flex-1">{draw(sheet.title)}</div>
      {sheet.stamp && (
        <div className="shrink-0 whitespace-nowrap" style={{ ...baseStyle(sheet.stamp.base), paddingBottom: points(3) }}>
          <SheetText text={sheet.stamp.text} base={sheet.stamp.base} />
        </div>
      )}
    </div>
  );
}

function DayRows({ day, firstRow, draw }: { day: SheetDay; firstRow: number; draw: DrawCell }) {
  return (
    <tbody className="break-inside-avoid" style={fitSpace(day.scale.space)}>
      {/* White space above the day's band. */}
      <tr aria-hidden>
        <td colSpan={3} style={{ height: spaced(SHEET.dayGap), padding: 0 }} />
      </tr>
      {day.lines.map(({ id, date, time, subject, venue }, index) => {
        const at = { "data-row": firstRow + index };
        if (date) {
          return (
            <tr key={id} className="align-top">
              <td
                colSpan={3}
                {...at}
                data-col={0}
                data-cell={date.key}
                style={{ ...textSides, background: day.fill, paddingTop: spaced(SHEET.bandTop), paddingBottom: spaced(SHEET.bandBottom) }}
              >
                {draw(date)}
              </td>
            </tr>
          );
        }
        // Meetings after the first in a day have a hairline above them.
        const edge: CSSProperties = {
          paddingTop: spaced(SHEET.rowTop),
          paddingBottom: spaced(SHEET.rowBottom),
          borderTop: day.lines[index - 1]?.date ? undefined : hairline,
        };
        return (
          <tr key={id} className="align-baseline">
            <td {...at} data-col={0} data-cell={time?.key} style={{ ...edge, ...textSides }}>
              {time && draw(time)}
            </td>
            <td {...at} data-col={1} data-cell={subject?.key} style={{ ...edge, ...textSides }}>
              {subject && draw(subject, TOUCH)}
            </td>
            <td {...at} data-col={2} data-cell={venue?.cell?.key} style={{ ...edge, ...venueSides, borderLeft: hairline }}>
              {venue?.cell && draw(venue.cell)}
            </td>
          </tr>
        );
      })}
    </tbody>
  );
}

function BoxRows({ box, space, firstRow, draw }: { box: NonNullable<EngagementSheet["box"]>; space: number; firstRow: number; draw: DrawCell }) {
  const last = box.rows.length - 1;
  const boxSides = { paddingLeft: points(BOX_INSET), paddingRight: points(SHEET.cellRight) };
  return (
    <tbody className="break-inside-avoid" style={fitSpace(space)}>
      {/* White space above the box. */}
      <tr aria-hidden>
        <td colSpan={3} style={{ height: spaced(SHEET.boxGap), padding: 0 }} />
      </tr>
      {box.rows.map((row, index) => {
        const edge: CSSProperties = {
          background: SHEET_COLOR.box,
          paddingTop: spaced((index === 0 ? SHEET.boxTop : 0) + 1),
          paddingBottom: spaced((index === last ? SHEET.boxBottom : 0) + 1),
          borderTop: index === 0 ? hairline : undefined,
          borderBottom: index === last ? hairline : undefined,
        };
        const bar = { borderLeft: `${points(SHEET.boxBar)} solid ${SHEET_COLOR.header}` };
        const end = { borderRight: hairline };
        const at = { "data-row": firstRow + index };
        if (row.kind === "entry") {
          return (
            <tr key={row.id} className="align-top">
              <td colSpan={2} {...at} data-col={1} data-cell={row.subject.key} style={{ ...boxSides, ...edge, ...bar }}>
                {draw(row.subject, TOUCH)}
              </td>
              <td {...at} data-col={2} data-cell={row.venue.key} style={{ ...venueSides, ...edge, ...end }}>
                {draw(row.venue)}
              </td>
            </tr>
          );
        }
        if (row.kind === "notes") {
          return (
            <tr key={row.id} className="align-top">
              <td colSpan={3} {...at} data-col={0} style={{ ...boxSides, ...edge, ...bar, ...end }}>
                <div
                  className="grid"
                  style={{
                    gridTemplateColumns: noteWidths(row.cells, measureByTable)
                      .map((width) => `minmax(0, ${width}fr)`)
                      .join(" "),
                    columnGap: points(SHEET.noteGap),
                  }}
                >
                  {row.cells.map((cell) => draw(cell, TOUCH))}
                </div>
              </td>
            </tr>
          );
        }
        return (
          <tr key={row.id} className="align-top">
            <td colSpan={3} {...at} data-col={0} data-cell={row.cell.key} style={{ ...boxSides, ...edge, ...bar, ...end }}>
              {draw(row.cell, TOUCH)}
            </td>
          </tr>
        );
      })}
    </tbody>
  );
}

export function SheetTable({ sheet, draw }: { sheet: EngagementSheet; draw: DrawCell }) {
  const { page } = sheet.scale;
  const firstRows = sheet.days.map((_, index) => sheet.days.slice(0, index).reduce((sum, day) => sum + day.lines.length, 0));
  const dayRows = sheet.days.reduce((sum, day) => sum + day.lines.length, 0);
  const widths = columnWidths(page.when);
  const [date] = widths;
  const total = widths.reduce((sum, width) => sum + width, 0);
  return (
    <table className="w-full table-fixed border-collapse" style={{ "--date-column": `${(date / total) * 100}%` } as CSSProperties}>
      <colgroup>
        {/* Phones show the text at its normal size, so their columns stay as they are. */}
        <col className="w-[72px] sm:w-[var(--date-column)] print:w-[var(--date-column)]" />
        <col />
        <col className="w-[78px] sm:w-[21.4%]" />
      </colgroup>
      <thead style={fitSpace(page.space)}>
        <tr style={{ height: spaced(SHEET.headerHeight) }}>
          {sheet.headings.map((heading, column) => (
            <th
              key={heading.key}
              scope="col"
              data-cell={heading.key}
              className="align-bottom"
              style={{ ...(column === 2 ? venueSides : textSides), paddingBottom: points(3), borderBottom: `1px solid ${SHEET_COLOR.headLine}` }}
            >
              {draw(heading)}
            </th>
          ))}
        </tr>
      </thead>
      {sheet.days.map((day, index) => (
        <DayRows key={day.key} day={day} firstRow={firstRows[index]} draw={draw} />
      ))}
      {sheet.box && <BoxRows box={sheet.box} space={sheet.scale.box.space} firstRow={dayRows} draw={draw} />}
    </table>
  );
}

/** The cells as rows of three columns, numbered like the table above. A merged venue is in every row it covers. */
export function sheetGrid(sheet: EngagementSheet): SheetCell[][][] {
  const list = (...cells: (SheetCell | null | undefined)[]) => cells.filter((cell) => cell !== null && cell !== undefined);
  // A day's band runs across the page, so its date is in all three columns.
  const days = sheet.days.flatMap((day) =>
    day.lines.map((line) =>
      line.date ? [[line.date], [line.date], [line.date]] : [list(line.time), list(line.subject), list(line.venue?.cell)]
    )
  );
  const box = (sheet.box?.rows ?? []).map((row) =>
    row.kind === "entry"
      ? [[row.subject], [row.subject], [row.venue]]
      : row.kind === "notes"
        ? [row.cells, row.cells, row.cells]
        : [[row.cell], [row.cell], [row.cell]]
  );
  return [...days, ...box];
}
