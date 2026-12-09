"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { Check } from "lucide-react";
import { flushSync } from "react-dom";
import { plainText } from "@/lib/rich-text";
import type { EngagementSheet, SheetCell } from "@/lib/engagement-sheet";
import { peopleCount } from "@/lib/people";
import type { Engagement } from "@/lib/types";
import { PeopleMark } from "./people-mark";
import { SheetTable } from "./sheet-table";
import { baseStyle, SheetText } from "./sheet-text";

/** True only while the browser is printing, when the sheet is enlarged to take up the whole page. */
export function usePrinting(): boolean {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    // The print button and Ctrl+P both come through here. The page must be drawn again before it is printed.
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);
  return printing;
}

/** A sheet to be read: pressing a meeting anywhere along its row opens it. */
export function ReadSheet({
  sheet,
  entries,
  marked,
  onOpen,
  onComplete,
}: {
  sheet: EngagementSheet;
  entries: Engagement[];
  /** A meeting to pick out, such as one that was searched for. */
  marked?: string | null;
  onOpen: (entry: Engagement) => void;
  /** Gives each meeting a tick, shown with the pointer, to take it off the sheet as complete. */
  onComplete?: (entry: Engagement) => void;
}) {
  const meeting = (key: string | undefined) => entries.find((entry) => !entry.footer && key === `subject:${entry.id}`);

  const draw = (cell: SheetCell, className = "") => {
    const entry = meeting(cell.key);
    const count = entry ? peopleCount(entry) : 0;
    const link = Boolean(entry?.link);
    const cellDiv = (
      <div
        key={cell.key}
        className={`sheet-cell ${className} ${entry && entry.id === marked ? "sheet-hit" : ""}`}
        style={baseStyle(cell.base)}
        data-cell={cell.key}
        {...(entry && { role: "button", tabIndex: 0, "aria-label": `Show ${plainText(cell.text)}` })}
      >
        <SheetText text={cell.text} base={cell.base} after={count > 0 || link ? <PeopleMark count={count} link={link} /> : undefined} />
      </div>
    );
    if (!entry || !onComplete) return cellDiv;
    return (
      <div key={cell.key} className="relative min-w-0">
        {cellDiv}
        <button
          type="button"
          aria-label={`Mark complete: ${entry.subject}`}
          title="Mark complete"
          className="row-tick no-print absolute -top-0.5 right-0 flex h-5 w-5 items-center justify-center rounded-full border border-line bg-white text-good shadow-sm"
          onClick={(event) => {
            event.stopPropagation();
            onComplete(entry);
          }}
        >
          <Check className="h-3 w-3" aria-hidden />
        </button>
      </div>
    );
  };

  const open = (target: EventTarget) => {
    const row = (target as Element).closest("tr");
    const entry = meeting(row?.querySelector<HTMLElement>('[data-cell^="subject:"]')?.dataset.cell);
    if (entry) onOpen(entry);
    return Boolean(entry);
  };

  return (
    <div
      id="engagement-sheet"
      className="sheet-paper sheet-view bg-white p-1.5 pb-3 text-black sm:p-6"
      onClick={(event) => open(event.target)}
      onKeyDown={(event) => {
        if ((event.key === "Enter" || event.key === " ") && open(event.target)) event.preventDefault();
      }}
    >
      <div className="sheet-title" style={{ "--fit-space": sheet.scale.page.space } as CSSProperties}>
        {draw(sheet.title)}
      </div>
      {sheet.days.length === 0 && !sheet.box ? <p className="py-6 text-center text-sm">Nothing upcoming.</p> : <SheetTable sheet={sheet} draw={draw} />}
    </div>
  );
}
