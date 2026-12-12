import type { CSSProperties, ReactNode } from "react";
import { fittedSize, type CellBase } from "@/lib/engagement-sheet";
import { lineText, type RichLine, type RichStyle, type RichText } from "@/lib/rich-text";

const FONT: Record<NonNullable<RichStyle["font"]>, string> = {
  Calibri: "var(--sheet-calibri)",
  Arial: "var(--sheet-arial)",
  "Times New Roman": "var(--sheet-times-new-roman)",
  Cambria: "var(--sheet-cambria)",
};

/** Both sizes are given, because a phone shows the sheet at full size: see `.sheet` in globals.css. */
const sizeStyle = (full: number, fit: number) => ({ "--full": full, "--fit": fit }) as CSSProperties;

export const baseStyle = (base: CellBase): CSSProperties => ({
  ...sizeStyle(base.size, base.fit),
  color: base.color,
  textAlign: base.align,
  fontWeight: base.bold === false ? 400 : undefined,
  textDecoration: base.strike ? "line-through" : undefined,
});

/** Only what differs from the cell, which is Calibri in its own colour, bold or not as its kind is. */
export const runStyle = (run: RichStyle, base: CellBase): CSSProperties => ({
  ...(run.size ? sizeStyle(run.size, fittedSize(run, base)) : {}),
  color: run.color,
  backgroundColor: run.highlight,
  fontWeight: run.bold === false ? 400 : run.bold === true ? 700 : undefined,
  fontStyle: run.italic ? "italic" : undefined,
  textDecoration: run.underline ? (base.strike ? "underline line-through" : "underline") : undefined,
  fontFamily: run.font && FONT[run.font],
});

/** A line is as tall as its largest text, as in Word, rather than at least as tall as the cell's own size. */
export function lineSizes(runs: RichStyle[], base: CellBase): { full: number; fit: number } {
  if (runs.length === 0) return { full: base.size, fit: base.fit };
  return {
    full: Math.max(...runs.map((run) => run.size ?? base.size)),
    fit: Math.max(...runs.map((run) => fittedSize(run, base))),
  };
}

function Line({ line, base, after }: { line: RichLine; base: CellBase; after?: ReactNode }) {
  const { full, fit } = lineSizes(line.runs, base);
  return (
    <p style={{ ...sizeStyle(full, fit), textAlign: line.align }}>
      {lineText(line) ? (
        line.runs.map((run, at) => (
          <span key={at} style={runStyle(run, base)}>
            {run.text}
          </span>
        ))
      ) : (
        <br />
      )}
      {after}
    </p>
  );
}

/** `after` goes at the end of the last line, for marks shown on screen only. */
export function SheetText({ text, base, after }: { text: RichText; base: CellBase; after?: ReactNode }) {
  return text.map((line, at) => <Line key={at} line={line} base={base} after={at === text.length - 1 ? after : undefined} />);
}
