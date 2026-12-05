/** Each font is drawn with a free one of the same letter widths, except in Word, which has the real ones. */
export const SHEET_FONTS = ["Calibri", "Arial", "Times New Roman", "Cambria"] as const;
export type SheetFont = (typeof SHEET_FONTS)[number];

export const ALIGNMENTS = ["left", "center", "right"] as const;
export type Alignment = (typeof ALIGNMENTS)[number];

export const MIN_FONT_SIZE = 4;
export const MAX_FONT_SIZE = 48;
export const MAX_LINES = 40;

/** Anything left out follows the cell's own default, so it still changes when the default does. */
export interface RichStyle {
  color?: string;
  highlight?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  font?: SheetFont;
  size?: number;
}

export interface RichRun extends RichStyle {
  text: string;
}

export interface RichLine {
  align?: Alignment;
  runs: RichRun[];
}

export type RichText = RichLine[];

export type StylePatch = { [K in keyof RichStyle]?: RichStyle[K] | null };

const STYLE_KEYS = ["color", "highlight", "bold", "italic", "underline", "font", "size"] as const;

export const richText = (text: string, style: RichStyle = {}): RichText => [{ runs: text ? [{ ...style, text }] : [] }];

export const lineText = (line: RichLine): string => line.runs.map((run) => run.text).join("");

export const squeeze = (text: string): string => text.replace(/\s+/g, " ").trim();

/** The text as one line, the way it is kept in the entry itself. */
export const plainText = (text: RichText): string => squeeze(text.map(lineText).join(" "));

/** Keeps what is valid of some formatting that came in with pasted text. */
export function cleanStyle(raw: unknown): RichStyle {
  const { color, highlight, bold, italic, underline, font, size } = (raw ?? {}) as Record<string, unknown>;
  const isColor = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/.test(value);
  const style: RichStyle = {};
  if (isColor(color)) style.color = color;
  if (isColor(highlight)) style.highlight = highlight;
  if (typeof bold === "boolean") style.bold = bold;
  if (typeof italic === "boolean") style.italic = italic;
  if (typeof underline === "boolean") style.underline = underline;
  if (SHEET_FONTS.includes(font as SheetFont)) style.font = font as SheetFont;
  if (typeof size === "number" && size >= MIN_FONT_SIZE && size <= MAX_FONT_SIZE) style.size = size;
  return style;
}

const sameStyle = (a: RichStyle, b: RichStyle) => STYLE_KEYS.every((key) => a[key] === b[key]);

export const sameText = (a: RichText, b: RichText): boolean =>
  a.length === b.length &&
  a.every(
    (line, index) =>
      line.align === b[index].align &&
      line.runs.length === b[index].runs.length &&
      line.runs.every((run, at) => run.text === b[index].runs[at].text && sameStyle(run, b[index].runs[at]))
  );

export function hasFormatting(text: RichText): boolean {
  return text.length > 1 || text.some((line) => line.align || line.runs.some((run) => !sameStyle(run, {})));
}

/** Joins neighbouring runs that look the same, and drops empty ones. */
export function tidy(text: RichText): RichText {
  return text.map((line) => {
    const runs: RichRun[] = [];
    for (const run of line.runs) {
      const last = runs[runs.length - 1];
      if (!run.text) continue;
      if (last && sameStyle(last, run)) last.text += run.text;
      else runs.push({ ...run });
    }
    return line.align ? { align: line.align, runs } : { runs };
  });
}

/** Asks for the default rather than spelling it out, so that plain text stays plain. */
export function withDefaults(patch: StylePatch): StylePatch {
  const next = { ...patch };
  if (next.bold) next.bold = null;
  if (next.italic === false) next.italic = null;
  if (next.underline === false) next.underline = null;
  if (next.font === "Calibri") next.font = null;
  return next;
}

/** Null in the patch puts that property back to the cell's default. */
export function restyle(text: RichText, patch: StylePatch): RichText {
  return tidy(
    text.map((line) => ({
      ...line,
      runs: line.runs.map((run) => {
        const kept = Object.entries({ ...run, ...patch }).filter(([, value]) => value !== null && value !== undefined);
        return Object.fromEntries(kept) as unknown as RichRun;
      }),
    }))
  );
}

/** One whole size up or down from the size some text has now, which may be a half. */
export const stepSize = (size: number, change: 1 | -1): number =>
  Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, change > 0 ? Math.floor(size) + 1 : Math.ceil(size) - 1));

/** Makes every run one size larger or smaller than it is now, so that different sizes stay different. */
export const resize = (text: RichText, sizeOf: (run: RichRun) => number, change: 1 | -1): RichText =>
  tidy(text.map((line) => ({ ...line, runs: line.runs.map((run) => ({ ...run, size: stepSize(sizeOf(run), change) })) })));

export const realign = (text: RichText, align: Alignment | null): RichText =>
  text.map(({ runs }) => (align ? { align, runs } : { runs }));

export const clearFormatting = (text: RichText): RichText =>
  tidy(text.map((line) => ({ runs: line.runs.map((run) => ({ text: run.text })) })));
