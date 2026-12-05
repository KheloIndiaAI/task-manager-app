import type { CSSProperties, ReactNode } from "react";
import { columnWidths, SHEET, SHEET_COLOR, type EngagementSheet, type SheetCell, type SheetDay } from "@/lib/engagement-sheet";
import { noteWidths } from "@/lib/sheet-layout";
import { measureByTable } from "@/lib/sheet-measure";

const columnLine = `1px solid ${SHEET_COLOR.columnLine}`;
const rowLine = `1px solid ${SHEET_COLOR.rowLine}`;
const venueLine = `1px solid ${SHEET_COLOR.venueLine}`;

const points = (value: number) => `calc(var(--pt) * ${value})`;
const spaced = (value: number) => `calc(var(--pt) * var(--space) * ${value})`;
const textSides = { paddingLeft: points(SHEET.cellLeft), paddingRight: points(SHEET.cellRight) };
const venueSides = { paddingLeft: points(SHEET.venueSide), paddingRight: points(SHEET.venueSide) };
const fitSpace = (space: number) => ({ "--fit-space": space }) as CSSProperties;

/** Draws a cell. The one being edited is drawn differently from the rest. */
type DrawCell = (cell: SheetCell, className?: string) => ReactNode;

// Rows are too close together to hit with a finger, so a phone gets some room under each.
const TOUCH = "max-sm:pb-3";

function DayRows({ day, firstRow, draw }: { day: SheetDay; firstRow: number; draw: DrawCell }) {
  return (
    <tbody className="break-inside-avoid" style={{ background: day.fill, ...fitSpace(day.scale.space) }}>
      {day.lines.map(({ id, date, time, subject, venue, gap }, index) => {
        const isFirst = index === 0;
        const isLast = index === day.lines.length - 1;
        const edge: CSSProperties = {
          paddingTop: isFirst ? spaced(SHEET.cellTop) : 0,
          paddingBottom: isLast ? spaced(SHEET.cellBottom) : 0,
          borderTop: isFirst ? rowLine : undefined,
          borderBottom: isLast ? rowLine : undefined,
        };
        // Clicking beside a date that stands alone opens the first entry under it.
        const next = day.lines[index + 1];
        const at = { "data-row": firstRow + index };
        return (
          <tr key={id} className="align-top">
            <td
              {...at}
              data-col={0}
              data-cell={(date ?? time)?.key}
              style={{ ...edge, ...textSides, borderLeft: columnLine, borderRight: columnLine }}
            >
              {date && time ? (
                <div className="flex flex-wrap" style={{ columnGap: points(2.5) }}>
                  {draw(date)}
                  {draw(time, "min-w-[1em] flex-1")}
                </div>
              ) : (
                (date ?? time) && draw((date ?? time)!)
              )}
            </td>
            <td {...at} data-col={1} data-cell={(subject ?? next?.subject)?.key} style={{ ...edge, ...textSides }}>
              {subject && draw(subject, TOUCH)}
              {/* The blank line between two of today's entries. */}
              {gap && (
                <div aria-hidden style={{ "--full": gap.size, "--fit": gap.fit } as CSSProperties}>
                  <br />
                </div>
              )}
            </td>
            {venue && (
              <td
                {...at}
                data-col={2}
                data-cell={(venue.cell ?? next?.venue?.cell)?.key}
                rowSpan={venue.span}
                className="align-middle"
                style={{
                  ...edge,
                  ...venueSides,
                  paddingBottom: index + venue.span === day.lines.length ? spaced(SHEET.cellBottom) : 0,
                  borderLeft: venueLine,
                  borderRight: venueLine,
                  borderTop: isFirst ? venueLine : undefined,
                  borderBottom: index + venue.span === day.lines.length ? venueLine : undefined,
                }}
              >
                {venue.cell && draw(venue.cell)}
              </td>
            )}
          </tr>
        );
      })}
    </tbody>
  );
}

function BoxRows({ box, space, firstRow, draw }: { box: NonNullable<EngagementSheet["box"]>; space: number; firstRow: number; draw: DrawCell }) {
  const last = box.rows.length - 1;
  return (
    <tbody className="break-inside-avoid" style={{ background: SHEET_COLOR.box, border: rowLine, ...fitSpace(space) }}>
      {box.rows.map((row, index) => {
        const edge: CSSProperties = {
          paddingTop: index === 0 ? spaced(SHEET.boxTop) : 0,
          paddingBottom: index === last ? spaced(SHEET.boxBottom) : 0,
        };
        const at = { "data-row": firstRow + index };
        if (row.kind === "entry") {
          return (
            <tr key={row.id} className="align-top">
              <td colSpan={2} {...at} data-col={1} data-cell={row.subject.key} style={{ ...textSides, ...edge }}>
                {draw(row.subject, TOUCH)}
              </td>
              <td {...at} data-col={2} data-cell={row.venue.key} style={{ ...venueSides, ...edge }}>
                {draw(row.venue)}
              </td>
            </tr>
          );
        }
        if (row.kind === "notes") {
          return (
            <tr key={row.id} className="align-top">
              <td colSpan={3} {...at} data-col={0} style={{ ...textSides, ...edge }}>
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
            <td colSpan={3} {...at} data-col={0} data-cell={row.cell.key} style={{ ...textSides, ...edge }}>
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
        <col className="w-[88px] sm:w-[var(--date-column)] print:w-[var(--date-column)]" />
        <col />
        <col className="w-[78px] sm:w-[19.5%]" />
      </colgroup>
      <thead style={fitSpace(page.space)}>
        <tr style={{ background: SHEET_COLOR.header, height: spaced(SHEET.headerHeight) }}>
          {sheet.headings.map((heading) => (
            <th key={heading.key} scope="col" data-cell={heading.key} className="align-middle" style={{ border: columnLine, borderBottom: rowLine }}>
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
  const days = sheet.days.flatMap((day) => {
    let venue: SheetCell | null = null;
    return day.lines.map((line) => {
      if (line.venue) venue = line.venue.cell;
      return [list(line.date, line.time), list(line.subject), list(venue)];
    });
  });
  const box = (sheet.box?.rows ?? []).map((row) =>
    row.kind === "entry"
      ? [[row.subject], [row.subject], [row.venue]]
      : row.kind === "notes"
        ? [row.cells, row.cells, row.cells]
        : [[row.cell], [row.cell], [row.cell]]
  );
  return [...days, ...box];
}
