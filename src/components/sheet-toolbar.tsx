"use client";

import { useState, type ReactNode } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Baseline,
  BetweenHorizontalStart,
  Ban,
  Bold,
  CircleCheck,
  Highlighter,
  Italic,
  Minus,
  PaintBucket,
  Plus,
  Redo2,
  RemoveFormatting,
  SlidersHorizontal,
  SquareDashedMousePointer,
  Trash2,
  Underline,
  Undo2,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { ALIGNMENTS, SHEET_FONTS, type Alignment, type SheetFont, type StylePatch } from "@/lib/rich-text";
import type { SelectionLook } from "./sheet-cell-editor";

const SIZES = [6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48];

// Google Docs' own palette, which is where most of the sheet's colours come from, with its Word blue first.
const PALETTE = `
  2f5496 1f3864 8eaadb d9e2f3 7f7f7f 595959 ff6600 00b050 00b0f0 7030a0
  000000 434343 666666 999999 b7b7b7 cccccc d9d9d9 efefef f3f3f3 ffffff
  980000 ff0000 ff9900 ffff00 00ff00 00ffff 4a86e8 0000ff 9900ff ff00ff
  e6b8af f4cccc fce5cd fff2cc d9ead3 d0e0e3 c9daf8 cfe2f3 d9d2e9 ead1dc
  dd7e6b ea9999 f9cb9c ffe599 b6d7a8 a2c4c9 a4c2f4 9fc5e8 b4a7d6 d5a6bd
  cc4125 e06666 f6b26b ffd966 93c47d 76a5af 6d9eeb 6fa8dc 8e7cc3 c27ba0
  a61c00 cc0000 e69138 f1c232 6aa84f 45818e 3c78d8 3d85c6 674ea7 a64d79
  85200c 990000 b45f06 bf9000 38761d 134f5c 1155cc 0b5394 351c75 741b47
  5b0f00 660000 783f04 7f6000 274e13 0c343d 1c4587 073763 20124d 4c1130`
  .trim()
  .split(/\s+/)
  .map((color) => `#${color}`);

type Panel = "color" | "highlight" | "fill";
const PANEL: Record<Panel, { label: string; reset: string }> = {
  color: { label: "Text colour", reset: "Sheet colour" },
  highlight: { label: "Highlight", reset: "No highlight" },
  fill: { label: "Day colour", reset: "Sheet colour" },
};
const ALIGN_ICON = { left: AlignLeft, center: AlignCenter, right: AlignRight };

function Tool({
  icon: Icon,
  label,
  pressed,
  bar,
  ...props
}: {
  icon: LucideIcon;
  label: string;
  pressed?: boolean;
  /** The colour shown under the icon. */
  bar?: string | null;
  disabled?: boolean;
  onClick: () => void;
  "aria-expanded"?: boolean;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md lg:w-7.5 text-ink transition-colors enabled:hover:bg-raised disabled:opacity-35 aria-expanded:bg-accent-soft aria-pressed:bg-accent-soft aria-pressed:text-accent-ink"
      {...props}
    >
      <Icon className="h-4.5 w-4.5" aria-hidden />
      {bar !== undefined && (
        <span aria-hidden className="absolute bottom-1 left-2 right-2 h-1 rounded-sm border border-line" style={{ background: bar ?? "transparent" }} />
      )}
    </button>
  );
}

/** Tools that stay together when the toolbar wraps. */
const Group = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <div className={`mr-1 flex shrink-0 items-center gap-0.5 border-r border-line pr-1 ${className}`}>{children}</div>
);

export interface SheetToolbarProps {
  /** Null when nothing is selected, which turns the formatting tools off. */
  look: SelectionLook | null;
  fill: string | null;
  canUndo: boolean;
  canRedo: boolean;
  hasRow: boolean;
  /** False for footer lines, which are not meetings. */
  hasMeeting: boolean;
  /** Whether a row is selected that can be ticked off as complete. */
  canComplete: boolean;
  /** Whether a meeting is selected that can be cancelled, and whether every one selected already is. */
  canCancel: boolean;
  cancelled: boolean;
  canDelete: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onStyle: (patch: StylePatch) => void;
  onStep: (change: 1 | -1) => void;
  onAlign: (align: Alignment) => void;
  onClear: () => void;
  onFill: (color: string | null) => void;
  onSelectAll: () => void;
  onAddRow: () => void;
  onDetails: () => void;
  onPeople: () => void;
  onComplete: () => void;
  onCancel: () => void;
  onDeleteRow: () => void;
  status: ReactNode;
}

export function SheetToolbar({
  look,
  fill,
  canUndo,
  canRedo,
  hasRow,
  hasMeeting,
  canComplete,
  canCancel,
  cancelled,
  canDelete,
  onUndo,
  onRedo,
  onStyle,
  onStep,
  onAlign,
  onClear,
  onFill,
  onSelectAll,
  onAddRow,
  onDetails,
  onPeople,
  onComplete,
  onCancel,
  onDeleteRow,
  status,
}: SheetToolbarProps) {
  const [openPanel, setPanel] = useState<Panel | null>(null);
  const off = !look;
  const panel = openPanel && !(openPanel === "fill" ? fill === null : off) ? openPanel : null;
  const toggle = (name: Panel) => setPanel(panel === name ? null : name);
  const pick = (color: string | null) => {
    if (panel === "fill") onFill(color);
    else if (panel) onStyle({ [panel]: color });
    setPanel(null);
  };
  const size = look?.size ?? null;
  const current = panel === "fill" ? fill : panel ? look?.[panel] : null;
  const select = "h-9 shrink-0 rounded-md border border-transparent bg-transparent px-1 text-sm text-ink enabled:hover:bg-raised disabled:opacity-35";

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      // Pressing a button must not take the cursor out of the text it is about to change.
      onMouseDown={(event) => {
        if (!(event.target as HTMLElement).closest("select, input")) event.preventDefault();
      }}
      className="no-print sticky top-0 z-10 mx-auto mb-3 max-w-[920px] rounded-xl border border-line bg-surface shadow-sm"
    >
      <div className="flex items-center overflow-x-auto px-1.5 py-1 max-md:[scrollbar-width:none] md:flex-wrap">
        <Group>
          <Tool icon={Undo2} label="Undo" disabled={!canUndo} onClick={onUndo} />
          <Tool icon={Redo2} label="Redo" disabled={!canRedo} onClick={onRedo} />
          <Tool icon={SquareDashedMousePointer} label="Select the whole sheet" onClick={onSelectAll} />
        </Group>
        <Group>
          <select
            aria-label="Font"
            className={`${select} w-26`}
            disabled={off}
            value={look?.font ?? ""}
            onChange={(event) => onStyle({ font: event.target.value as SheetFont })}
          >
            {!look?.font && <option value="">{off ? "Calibri" : "Mixed"}</option>}
            {SHEET_FONTS.map((font) => (
              <option key={font}>{font}</option>
            ))}
          </select>
        </Group>
        <Group>
          <Tool icon={Minus} label="Smaller text" disabled={off} onClick={() => onStep(-1)} />
          <select
            aria-label="Text size"
            className={`${select} w-14 border-line!`}
            disabled={off}
            value={size ?? ""}
            onChange={(event) => onStyle({ size: Number(event.target.value) })}
          >
            {size === null && <option value="">{off ? "11" : "–"}</option>}
            {[...new Set([...SIZES, ...(size ? [size] : [])])]
              .sort((a, b) => a - b)
              .map((value) => (
                <option key={value}>{value}</option>
              ))}
          </select>
          <Tool icon={Plus} label="Larger text" disabled={off} onClick={() => onStep(1)} />
        </Group>
        <Group>
          <Tool icon={Bold} label="Bold" disabled={off} pressed={Boolean(look?.bold)} onClick={() => onStyle({ bold: !look?.bold })} />
          <Tool icon={Italic} label="Italic" disabled={off} pressed={Boolean(look?.italic)} onClick={() => onStyle({ italic: !look?.italic })} />
          <Tool icon={Underline} label="Underline" disabled={off} pressed={Boolean(look?.underline)} onClick={() => onStyle({ underline: !look?.underline })} />
          <Tool icon={Baseline} label="Text colour" disabled={off} bar={look?.color ?? null} aria-expanded={panel === "color"} onClick={() => toggle("color")} />
          <Tool icon={Highlighter} label="Highlight" disabled={off} bar={look?.highlight ?? null} aria-expanded={panel === "highlight"} onClick={() => toggle("highlight")} />
          <Tool icon={PaintBucket} label="Day colour" disabled={fill === null} bar={fill} aria-expanded={panel === "fill"} onClick={() => toggle("fill")} />
        </Group>
        <Group>
          {ALIGNMENTS.map((align) => (
            <Tool key={align} icon={ALIGN_ICON[align]} label={`Align ${align}`} disabled={off} pressed={look?.align === align} onClick={() => onAlign(align)} />
          ))}
          <Tool icon={RemoveFormatting} label="Clear formatting" disabled={off} onClick={onClear} />
        </Group>
        {/* First on a phone, where the end of the toolbar is out of sight. */}
        <Group className="max-sm:order-first">
          <Tool icon={BetweenHorizontalStart} label="Add a row below" disabled={!hasRow} onClick={onAddRow} />
          <Tool icon={UserPlus} label="Link, contact and attendees" disabled={!hasMeeting} onClick={onPeople} />
          <Tool icon={SlidersHorizontal} label="Date, time and type" disabled={!hasRow} onClick={onDetails} />
          <Tool icon={CircleCheck} label="Mark complete" disabled={!canComplete} onClick={onComplete} />
          <Tool
            icon={Ban}
            label={cancelled ? "Not cancelled after all" : "Cancel meeting (strike it through)"}
            disabled={!canCancel}
            pressed={canCancel && cancelled}
            onClick={onCancel}
          />
          <Tool icon={Trash2} label="Delete row" disabled={!canDelete} onClick={onDeleteRow} />
        </Group>
        <span className="ml-auto shrink-0 pl-2 pr-1 text-xs text-muted" aria-live="polite">
          {status}
        </span>
      </div>

      {panel && (
        <div className="absolute left-2 top-full z-20 mt-1 rounded-xl border border-line bg-surface p-3 shadow-lg" role="group" aria-label={PANEL[panel].label}>
          <div className="mb-2 flex items-center justify-between gap-3">
            <button type="button" className="min-h-9 rounded-md px-2 text-sm text-ink hover:bg-raised" onClick={() => pick(null)}>
              {PANEL[panel].reset}
            </button>
            <label className="flex min-h-9 items-center gap-2 text-sm text-muted">
              Custom
              <input
                type="color"
                aria-label={`Custom ${PANEL[panel].label.toLowerCase()}`}
                className="h-7 w-9 rounded border border-line bg-transparent"
                defaultValue={current ?? "#000000"}
                // React's onChange fires for every shade passed over. This one waits for the choice.
                ref={(input) => {
                  if (input) input.onchange = () => pick(input.value);
                }}
              />
            </label>
          </div>
          <div className="grid grid-cols-10 gap-0.5">
            {PALETTE.map((color) => (
              <button
                key={color}
                type="button"
                title={color}
                aria-label={color}
                aria-pressed={current === color}
                className="h-7 w-7 rounded-full border border-line aria-pressed:outline-2 aria-pressed:outline-offset-1 aria-pressed:outline-accent"
                style={{ background: color }}
                onClick={() => pick(color)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
