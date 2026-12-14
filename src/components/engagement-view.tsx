"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import type { Editor } from "@tiptap/core";
import { useRouter } from "next/navigation";
import { BookUser, Check, Download, Eye, FileText, History, ImageDown, LogOut, Pencil, Plus, Printer, UserPlus, X } from "lucide-react";
import { clockAt, type Clock } from "@/lib/dates";
import { applyToEngagements, compareEngagements, isOver } from "@/lib/engagement-logic";
import { assembleSheet, EMPTY_FORMAT, groupByDate, resolveRun, sheetContent, type SheetCell } from "@/lib/engagement-sheet";
import { clearFormatting, plainText, realign, resize, restyle, sameText, tidy, withDefaults, type RichText } from "@/lib/rich-text";
import { cellEntries, editCell, editCells } from "@/lib/sheet-edit";
import { fitSheet, isOverfull, isShrunk } from "@/lib/sheet-layout";
import { measureByTable } from "@/lib/sheet-measure";
import { peopleCount } from "@/lib/people";
import type { Engagement, SheetChange } from "@/lib/types";
import { Agenda } from "./agenda";
import { useApp } from "./app-provider";
import { CapturePanel } from "./capture-panel";
import { EngagementDetails } from "./engagement-details";
import { GlobalSearch } from "./global-search";
import { ContactsView } from "./contacts-view";
import { HistoryView } from "./history-view";
import { LayoutSwitch } from "./layout-switch";
import { MeetingPanel, PeopleEditor } from "./people";
import { PeopleMark } from "./people-mark";
import { ReadSheet, usePrinting } from "./read-sheet";
import {
  alignSelection,
  clearSelection,
  readEditor,
  selectionLook,
  sharedLook,
  SheetCellEditor,
  stepSelection,
  styleSelection,
  type CursorStart,
} from "./sheet-cell-editor";
import { sheetFonts } from "./sheet-fonts";
import { sheetGrid, SheetTable, SheetTitle } from "./sheet-table";
import { baseStyle, SheetText } from "./sheet-text";
import { SheetToolbar } from "./sheet-toolbar";
import { btn, Empty, Sheet } from "./ui";
import { setTab, useLayout, useTab, type Tab } from "./use-tab";

/** The day and time in the app's time zone, looked at once a minute, so that meetings drop off the sheet on their own. */
function useClock(): Clock {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((value) => value + 1), 60_000);
    return () => clearInterval(timer);
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- read again each minute
  return useMemo(() => clockAt(), [tick]);
}

interface Spot {
  row: number;
  col: number;
}
interface Range {
  from: Spot;
  to: Spot;
}

const spotOf = (target: EventTarget | null): Spot | null => {
  const cell = target instanceof Element ? target.closest<HTMLElement>("td[data-row]") : null;
  return cell ? { row: Number(cell.dataset.row), col: Number(cell.dataset.col) } : null;
};

function cellsIn(grid: SheetCell[][][], range: Range | null): SheetCell[] {
  if (!range) return [];
  const between = (a: number, b: number, value: number) => value >= Math.min(a, b) && value <= Math.max(a, b);
  const cells = grid.flatMap((columns, row) =>
    between(range.from.row, range.to.row, row)
      ? columns.flatMap((list, col) => (between(range.from.col, range.to.col, col) ? list : []))
      : []
  );
  return [...new Set(cells)];
}

const TABS = [
  { id: "view", label: "View", icon: Eye },
  { id: "edit", label: "Edit", icon: Pencil },
  { id: "history", label: "History", icon: History },
  { id: "contacts", label: "Contacts", icon: BookUser },
] as const;

export function EngagementView() {
  const {
    engagements,
    sheetFormat,
    authEnabled,
    addEngagement,
    deleteEngagements,
    completeEngagements,
    cancelEngagements,
    saveSheet,
    saveState,
    flushSheet,
    canUndoSheet,
    canRedoSheet,
    undoSheet,
    redoSheet,
    notify,
  } = useApp();
  const clock = useClock();
  const router = useRouter();
  // Rows must not drop off the sheet while someone is typing in them.
  const [frozen, setFrozen] = useState<Clock | null>(null);
  const now = frozen ?? clock;
  const today = now.today;
  const [open, setOpen] = useState<{ key: string; start: CursorStart } | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [range, setRange] = useState<Range | null>(null);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [shownId, setShownId] = useState<string | null>(null);
  const [peopleId, setPeopleId] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const tab = useTab();
  const editingTab = tab === "edit";
  const onSheetTab = tab === "view" || editingTab;
  // On a phone the meetings are a list unless the sheet is asked for. The sheet stays on the page for printing.
  const asList = useLayout() === "list";
  const sheetOnPhone = asList ? "hidden print:block!" : "";
  const [showPast, setShowPast] = useState(false);
  const workspace = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; spot: Spot | null; ranging: boolean } | null>(null);

  // Only while printing, the sheet is enlarged to take up the whole page. Downloads and the screen keep the usual sizes.
  const printing = usePrinting();
  const content = useMemo(() => sheetContent(engagements, sheetFormat, now.today, now), [engagements, sheetFormat, now]);
  const sheet = useMemo(() => fitSheet(content, measureByTable, { fill: printing }), [content, printing]);
  const grid = useMemo(() => sheetGrid(sheet), [sheet]);
  const order = useMemo(() => [...new Set([sheet.title, ...sheet.headings, ...grid.flat(2)])], [sheet, grid]);
  const past = engagements.filter((entry) => isOver(entry, now)).sort(compareEngagements);
  const details = engagements.find((item) => item.id === detailsId);
  const shown = engagements.find((item) => item.id === shownId);
  const peopled = engagements.find((item) => item.id === peopleId);
  const isEmpty = sheet.days.length === 0 && !sheet.box;

  const openCell = (open && order.find((cell) => cell.key === open.key)) ?? null;
  const selected = cellsIn(grid, range);
  const selectedKeys = new Set(selected.map((cell) => cell.key));
  const editorState = useSyncExternalStore(
    useCallback(
      (onChange: () => void) => {
        editor?.on("transaction", onChange);
        return () => void editor?.off("transaction", onChange);
      },
      [editor]
    ),
    () => editor?.state ?? null,
    () => null
  );
  const look = openCell
    ? editorState && selectionLook(editorState, openCell.base)
    : selected.length > 0
      ? sharedLook(
          selected.flatMap((cell) => {
            const runs = cell.text.flatMap((line) => line.runs);
            return runs.length > 0 ? runs.map((run) => resolveRun(run, cell.base)) : [];
          }).concat(selected.every((cell) => !plainText(cell.text)) ? [resolveRun({ text: "" }, selected[0].base)] : []),
          selected.flatMap((cell) => cell.text.map((line) => line.align ?? cell.base.align))
        )
      : null;

  // ---- Saving what was typed ----

  const save = (change: SheetChange, message?: string) => {
    const after = applyToEngagements(engagements, change);
    const gone = after.filter((entry, at) => !entry.deletedAt && isOver(entry, now) && !isOver(engagements[at], now));
    saveSheet(change);
    if (message) notify(message);
    else if (gone.length > 0) notify("That meeting is over, so it's now under past entries.");
  };

  /** Saves the open cell. Safe to call at any time, as it does nothing when nothing was changed. */
  const commit = () => {
    if (!openCell || !editor || editor.isDestroyed) return;
    const typed = readEditor(editor);
    if (sameText(typed, tidy(openCell.text))) return;
    const result = editCell(openCell.key, typed, sheet.days, sheetFormat);
    if ("error" in result) notify(result.error, true);
    else save(result.change, result.message);
  };

  const close = () => {
    commit();
    setOpen(null);
    setEditor(null);
    setRange(null);
    setFrozen(null);
  };

  const openAt = (key: string, start: CursorStart) =>
    // Now rather than after the click, or iPhones won't bring up the keyboard.
    flushSync(() => {
      commit();
      setRange(null);
      setEditor(null);
      setFrozen(now);
      setOpen({ key, start });
    });

  const selectRange = (next: Range) => {
    commit();
    setOpen(null);
    setEditor(null);
    setFrozen(now);
    setRange(next);
  };
  const selectAll = () => grid.length > 0 && selectRange({ from: { row: 0, col: 0 }, to: { row: grid.length - 1, col: 2 } });

  const move = (step: 1 | -1) => {
    const next = order[order.findIndex((cell) => cell.key === openCell?.key) + step];
    if (next) openAt(next.key, "all");
    else close();
  };

  // ---- Toolbar ----

  // So much is on the page that even sizes picked by hand are scaled down, which looks like nothing happening.
  const warnIfFull = () => {
    const { page, box, days: scales } = sheet.scale;
    if ([page, box, ...scales].some((scale) => scale.manual < 1)) {
      notify("The page is full, so text sizes are scaled down to fit it. Clear formatting on any oversized text to free up room.", true);
    }
  };

  const changeSelected = (change: (text: RichText, cell: SheetCell) => RichText) => save(editCells(selected, change, sheet.days, sheetFormat));
  const entryId = openCell ? (cellEntries(openCell.key)[0] ?? null) : null;
  const dayOf = (cell: SheetCell) =>
    sheet.days.find(({ key, entries }) => cell.key === `day:${key}` || entries.some((entry) => cellEntries(cell.key).includes(entry.id)));
  const days = [...new Set((openCell ? [openCell] : selected).map(dayOf).filter((day) => day !== undefined))];
  const entry = engagements.find((item) => item.id === entryId) ?? (openCell ? days[0]?.entries[0] : undefined) ?? null;

  // What the bin deletes: the row being typed in, or every row with a cell selected.
  const doomed = openCell
    ? entry
      ? [entry]
      : []
    : engagements.filter((item) => selected.some((cell) => cellEntries(cell.key).includes(item.id)));

  const remove = (list: Engagement[]) => {
    if (list.length === 0) return;
    if (list.length > 1 && !window.confirm(`Delete these ${list.length} rows from the sheet?`)) return;
    // What was being typed in a row that is going is dropped; anything else is saved first.
    if (openCell && !list.some((item) => cellEntries(openCell.key).includes(item.id))) flushSync(commit);
    setOpen(null);
    setEditor(null);
    setRange(null);
    setFrozen(null);
    deleteEngagements(list);
  };

  /** Ticks meetings off as complete, which takes them off the sheet. Anything being typed is saved first. */
  const complete = (list: Engagement[], done = true) => {
    const meetings = list.filter((item) => !item.footer);
    if (meetings.length === 0) return;
    flushSync(commit);
    setOpen(null);
    setEditor(null);
    setRange(null);
    setFrozen(null);
    setShownId(null);
    completeEngagements(meetings, done);
  };

  /** Cancels meetings, or takes that back. They stay on the sheet, struck through. */
  const cancel = (list: Engagement[], cancelled: boolean) => {
    const meetings = list.filter((item) => !item.footer);
    if (meetings.length === 0) return;
    flushSync(commit);
    setOpen(null);
    setEditor(null);
    setRange(null);
    setFrozen(null);
    cancelEngagements(meetings, cancelled);
  };
  const allCancelled = (list: Engagement[]) => list.some((item) => !item.footer) && list.every((item) => item.footer || item.cancelledAt);

  const openPeople = (id: string) => {
    flushSync(close);
    setPeopleId(id);
  };

  const showTab = (next: Tab) => {
    if (next === tab) return;
    flushSync(close);
    setShownId(null);
    setTab(next);
    window.scrollTo(0, 0);
  };

  const latest = useRef({ commit, close, undo: () => {}, redo: () => {}, selectAll, selected, entry, isActive: false, editingTab });

  const addRow = async () => {
    flushSync(commit);
    if (!latest.current.entry) return;
    const { date, endDate, time, footer } = latest.current.entry;
    // With the same time it lands right under this row, whatever else the day holds. A footer line gets another footer line.
    const added = await addEngagement({ date, endDate, time, footer, subject: "New engagement" });
    if (added) openAt(`subject:${added.id}`, "all");
  };

  const undo = () => {
    if (editor && openCell && editor.can().undo()) editor.chain().focus().undo().run();
    else if (canUndoSheet) {
      close();
      undoSheet();
    }
  };
  const redo = () => {
    if (editor && openCell && editor.can().redo()) editor.chain().focus().redo().run();
    else if (canRedoSheet) {
      close();
      redoSheet();
    }
  };

  // ---- Things that happen outside the sheet ----

  useLayoutEffect(() => {
    latest.current = { commit, close, undo, redo, selectAll, selected, entry, isActive: Boolean(open || range), editingTab };
  });

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (latest.current.isActive && !workspace.current?.contains(target)) latest.current.close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (!latest.current.editingTab || document.querySelector("dialog[open]") || target.isContentEditable || /^(INPUT|TEXTAREA)$/.test(target.tagName)) return;
      const key = event.key.toLowerCase();
      const command = event.ctrlKey || event.metaKey;
      const action =
        command && (key === "y" || (key === "z" && event.shiftKey))
          ? latest.current.redo
          : command && key === "z"
            ? latest.current.undo
            : command && key === "a"
              ? latest.current.selectAll
              : key === "escape" && latest.current.isActive
                ? latest.current.close
                : null;
      if (!action) return;
      event.preventDefault();
      action();
    };
    const onCopy = (event: ClipboardEvent) => {
      if (latest.current.selected.length === 0) return;
      event.preventDefault();
      event.clipboardData?.setData("text/plain", latest.current.selected.map((cell) => plainText(cell.text)).filter(Boolean).join("\n"));
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") latest.current.commit();
    };
    const onUnload = () => latest.current.commit();
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("copy", onCopy);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onUnload);
      // Going to another page of the app closes the sheet without a click outside it.
      latest.current.commit();
    };
  }, []);

  // ---- Pointer and keyboard on the sheet ----

  const onPointerDown = (event: React.PointerEvent) => {
    const spot = spotOf(event.target);
    if (event.shiftKey && spot && (range || drag.current?.spot)) {
      event.preventDefault();
      selectRange({ from: range?.from ?? drag.current!.spot!, to: spot });
      drag.current = { x: event.clientX, y: event.clientY, spot: range?.from ?? drag.current!.spot, ranging: true };
      return;
    }
    drag.current = { x: event.clientX, y: event.clientY, spot, ranging: false };
  };

  const onPointerMove = (event: React.PointerEvent) => {
    const start = drag.current;
    const spot = spotOf(event.target);
    // With a finger, dragging scrolls.
    if (event.pointerType !== "mouse" || !(event.buttons & 1) || !start?.spot || !spot) return;
    const moved = spot.row !== start.spot.row || spot.col !== start.spot.col;
    if (!moved && !start.ranging) return;
    start.ranging = true;
    window.getSelection()?.removeAllRanges();
    if (range?.to.row !== spot.row || range?.to.col !== spot.col) selectRange({ from: start.spot, to: spot });
  };

  const onClick = (event: React.MouseEvent) => {
    if (drag.current?.ranging) return;
    const mark = (event.target as Element).closest<HTMLElement>("[data-people]")?.dataset.people;
    if (mark) return openPeople(mark);
    const key = (event.target as Element).closest<HTMLElement>("[data-cell]")?.dataset.cell;
    if (!key) close();
    else if (key !== open?.key) {
      const to = { x: event.clientX, y: event.clientY };
      const from = drag.current ?? to;
      // A tap or click that hardly moved places the cursor. Without this a tap can select a letter, to be typed over.
      openAt(key, { from: Math.hypot(from.x - to.x, from.y - to.y) < 6 ? to : from, to });
    }
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const key = (event.target as HTMLElement).dataset.cell;
    if (!key || (event.key !== "Enter" && event.key !== "F2" && event.key !== " ")) return;
    event.preventDefault();
    openAt(key, "end");
  };

  // The lines of the box under the table, which each get a button to delete them.
  const boxKeys = new Set(sheet.box?.rows.flatMap((row) => (row.kind === "notes" ? row.cells : row.kind === "entry" ? [row.subject] : [row.cell])).map((cell) => cell.key));

  const draw = (cell: SheetCell, className = "") => {
    const editing = openCell?.key === cell.key;
    const state = editing ? "editing" : selectedKeys.has(cell.key) ? "selected" : undefined;
    const common = { className: `sheet-cell ${className}`, style: baseStyle(cell.base), "data-cell": cell.key, "data-state": state };
    // Meetings, which can have people noted on them. Footer lines are not meetings.
    const meeting = boxKeys.has(cell.key) ? undefined : engagements.find((item) => cell.key === `subject:${item.id}`);
    const count = meeting ? peopleCount(meeting) : 0;
    const link = Boolean(meeting?.link);
    const drawn = editing ? (
      <div key={cell.key} {...common}>
        <SheetCellEditor
          cell={cell}
          start={open!.start}
          onReady={setEditor}
          keys={{ onLeave: close, onMove: move, onSelectAll: selectAll, onUndo: undo, onRedo: redo }}
        />
      </div>
    ) : (
      <div key={cell.key} {...common} role="button" tabIndex={0} aria-label={`Edit ${cell.label.toLowerCase()}: ${plainText(cell.text) || "empty"}`}>
        <SheetText text={cell.text} base={cell.base} after={count > 0 || link ? <PeopleMark count={count} link={link} entryId={meeting!.id} /> : undefined} />
      </div>
    );

    if (meeting) {
      return (
        <div key={cell.key} className="relative min-w-0">
          {drawn}
          <button
            type="button"
            aria-label={`Mark complete: ${meeting.subject}`}
            title="Mark complete"
            className="row-tick no-print absolute -top-0.5 right-0 flex h-5 w-5 items-center justify-center rounded-full border border-line bg-white text-good shadow-sm"
            onClick={(event) => {
              event.stopPropagation();
              complete([meeting]);
            }}
          >
            <Check className="h-3 w-3" aria-hidden />
          </button>
          {count === 0 && !link && (
            <button
              type="button"
              aria-label={`Add link, contact or attendees: ${meeting.subject}`}
              title="Add link, contact or attendees"
              className="people-add no-print absolute -top-0.5 right-0 flex h-5 w-5 items-center justify-center rounded-full border border-line bg-white text-accent shadow-sm"
              onClick={(event) => {
                event.stopPropagation();
                openPeople(meeting.id);
              }}
            >
              <UserPlus className="h-3 w-3" aria-hidden />
            </button>
          )}
        </div>
      );
    }

    const footer = boxKeys.has(cell.key) ? engagements.find((item) => cell.key === `subject:${item.id}`) : undefined;
    if (!footer) return drawn;
    return (
      <div key={cell.key} className="group relative min-w-0">
        {drawn}
        <button
          type="button"
          aria-label={`Delete footer line: ${footer.subject}`}
          title="Delete this line"
          // A touch screen has no pointer to show it with, so it appears with the line that was tapped.
          className={`no-print absolute -top-0.5 right-0 flex h-5 w-5 items-center justify-center rounded-full border border-line bg-white text-danger shadow-sm focus-visible:opacity-100 group-hover:opacity-100 sm:-right-5 pointer-coarse:-top-2 pointer-coarse:h-8 pointer-coarse:w-8 ${
            editing || selectedKeys.has(cell.key) ? "opacity-100" : "opacity-0 [@media(hover:none)]:hidden"
          }`}
          onClick={(event) => {
            event.stopPropagation();
            remove([footer]);
          }}
        >
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>
    );
  };

  // ---- Files ----

  /** Holds the download back until the last edit has been saved, since the server makes the file. */
  const onDownload = async (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!open && saveState === "saved") return;
    event.preventDefault();
    const link = event.currentTarget.href;
    flushSync(close);
    if (!(await flushSheet())) return;
    const anchor = Object.assign(document.createElement("a"), { href: link, download: "" });
    anchor.click();
  };

  /** The three downloads and Print, as buttons of the given look. */
  const files = (look: string, after?: () => void) => {
    const link = (format: string, label: string, Icon: typeof FileText, title?: string) => (
      <a
        className={look}
        href={`/api/engagements/export?format=${format}`}
        download
        title={title}
        onClick={(event) => {
          void onDownload(event);
          after?.();
        }}
      >
        <Icon className="h-4 w-4" aria-hidden /> {label}
      </a>
    );
    return (
      <>
        {link("pdf", "PDF", FileText)}
        {link("docx", "Word", FileText)}
        {link("png", "Image", ImageDown, "A 4K picture (PNG) that stays sharp when zoomed in or cropped")}
        <button
          type="button"
          className={look}
          onClick={() => {
            // The panel of buttons must be gone before the page is printed.
            flushSync(() => {
              close();
              after?.();
            });
            window.print();
          }}
        >
          <Printer className="h-4 w-4" aria-hidden /> Print
        </button>
      </>
    );
  };

  const status =
    saveState === "saving" ? (
      "Saving…"
    ) : saveState === "failed" ? (
      <button type="button" className="min-h-9 font-semibold text-danger underline underline-offset-4" onClick={() => void flushSheet()}>
        Not saved. Try again
      </button>
    ) : (
      "Saved"
    );

  return (
    // View and History are one column. Edit: on phones the title, then the panel to add from, then the sheet;
    // on wide screens the sheet on the left across about 70% of the width, drawn as large as that allows,
    // and the panel on the right, staying in view while the sheet scrolls.
    <div
      className={`${sheetFonts} mx-auto flex flex-col gap-4 print:block print:max-w-none ${
        editingTab
          ? "max-w-[735px] min-[960px]:grid min-[960px]:max-w-none min-[960px]:grid-cols-[minmax(0,7fr)_minmax(280px,3fr)] min-[960px]:gap-x-6"
          : tab === "view" || tab === "contacts"
            ? "max-w-[920px]"
            : "max-w-[735px] min-[960px]:max-w-none"
      }`}
    >
      <header className="no-print flex flex-col gap-3 min-[960px]:col-start-1 min-[960px]:row-start-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">Engagement</h1>
          <div className="flex items-center gap-2">
            {/* On a phone the tabs are at the bottom of the screen, under the thumb. */}
            <div
              role="tablist"
              aria-label="Sheet"
              className="flex gap-1 rounded-xl border border-line bg-raised p-1 max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-20 max-sm:rounded-none max-sm:border-x-0 max-sm:border-b-0 max-sm:bg-surface max-sm:px-2 max-sm:pb-[max(0.375rem,env(safe-area-inset-bottom))] max-sm:pt-1.5"
            >
              {TABS.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium text-muted transition-colors hover:text-ink aria-selected:bg-surface aria-selected:text-accent-ink aria-selected:shadow-sm max-sm:min-h-12 max-sm:flex-1 max-sm:flex-col max-sm:gap-0.5 max-sm:text-xs max-sm:aria-selected:bg-accent-soft max-sm:aria-selected:shadow-none"
                  onClick={() => showTab(id)}
                >
                  <Icon className="h-4 w-4 max-sm:h-5 max-sm:w-5" aria-hidden /> {label}
                </button>
              ))}
            </div>
            {onSheetTab && !isEmpty && (
              <button type="button" className={`${btn.secondary} sm:hidden`} onClick={() => setDownloading(true)}>
                <Download className="h-4 w-4" aria-hidden /> Share
              </button>
            )}
            {authEnabled && (
              <button
                type="button"
                className={`${btn.icon} -mr-2`}
                aria-label="Log out"
                title="Log out"
                onClick={async () => {
                  await fetch("/api/logout", { method: "POST" }).catch(() => {});
                  router.replace("/login");
                  router.refresh();
                }}
              >
                <LogOut className="h-4.5 w-4.5" aria-hidden />
              </button>
            )}
          </div>
        </div>
        <GlobalSearch
          onOpen={(item) => {
            flushSync(close);
            setDetailsId(null);
            setPeopleId(null);
            setAdding(false);
            setShownId(item.id);
          }}
        />
        {onSheetTab && !isEmpty && (
          <div className="flex flex-wrap justify-end gap-2 max-sm:hidden">{files(`${btn.secondary}`)}</div>
        )}
        {tab === "view" && !isEmpty && <LayoutSwitch />}
      </header>

      {tab === "history" && <HistoryView />}
      {tab === "contacts" && <ContactsView />}

      {/* Hidden rather than removed outside Edit, so that a note half typed or a recording is not lost. */}
      <div
        className={
          editingTab
            ? "no-print min-[960px]:sticky min-[960px]:top-8 min-[960px]:col-start-2 min-[960px]:row-span-2 min-[960px]:row-start-1 min-[960px]:self-start"
            : "hidden"
        }
      >
        <CapturePanel />
      </div>

      {tab === "view" && (
        <div className="sheet-column min-w-0">
          {isEmpty ? (
            <Empty title="Nothing upcoming">
              <button type="button" className={`${btn.primary} mt-3`} onClick={() => showTab("edit")}>
                <Pencil className="h-4 w-4" aria-hidden /> Add engagements
              </button>
            </Empty>
          ) : (
            <>
              {asList && (
                <div className="no-print">
                  <Agenda content={content} today={today} onOpen={(item) => setShownId(item.id)} onComplete={(item) => complete([item])} />
                </div>
              )}
              <div className={sheetOnPhone}>
                <ReadSheet sheet={sheet} entries={engagements} onOpen={(item) => setShownId(item.id)} onComplete={(item) => complete([item])} />
                <p className="no-print mt-2 text-center text-sm text-muted">Select a meeting to see its link, contact and attendees.</p>
              </div>
            </>
          )}
        </div>
      )}

      {/* The sheet is drawn to the width of this column: see .sheet-paper in globals.css. */}
      {editingTab && (
        <div className="sheet-column min-w-0 min-[960px]:col-start-1 min-[960px]:row-start-2">
          {engagements.length === 0 ? (
            <Empty title="No engagements yet">
              <p>
                Type, record or upload a note with the panel <span className="min-[960px]:hidden">above</span>
                <span className="hidden min-[960px]:inline">on the right</span> — meetings, calls and travel are picked out and
                added here. Start a line with Footer to put it in the box at the bottom.
              </p>
              <button type="button" className={`${btn.secondary} mt-3`} onClick={() => setAdding(true)}>
                <Plus className="h-4 w-4" aria-hidden /> Add a meeting by hand
              </button>
            </Empty>
          ) : (
            <>
              <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2">
                <LayoutSwitch onChange={() => flushSync(close)} />
                <button
                  type="button"
                  className={btn.secondary}
                  onClick={() => {
                    flushSync(close);
                    setAdding(true);
                  }}
                >
                  <Plus className="h-4 w-4" aria-hidden /> Add meeting
                </button>
              </div>
              {asList && (
                <div className="no-print">
                  <Agenda
                    content={content}
                    today={today}
                    onOpen={(item) => setDetailsId(item.id)}
                    onPeople={(item) => openPeople(item.id)}
                    onComplete={(item) => complete([item])}
                    onFooter={(item) => setDetailsId(item.id)}
                  />
                </div>
              )}
              <div ref={workspace} className={sheetOnPhone}>
                <SheetToolbar
                  look={look}
                  fill={days[0]?.fill ?? null}
                  canUndo={canUndoSheet || Boolean(openCell && editor?.can().undo())}
                  canRedo={canRedoSheet || Boolean(openCell && editor?.can().redo())}
                  hasRow={Boolean(entry)}
                  hasMeeting={Boolean(entry && !entry.footer)}
                  onPeople={() => entry && openPeople(entry.id)}
                  canComplete={doomed.some((item) => !item.footer)}
                  onComplete={() => complete(doomed)}
                  canCancel={doomed.some((item) => !item.footer)}
                  cancelled={allCancelled(doomed)}
                  onCancel={() => cancel(doomed, !allCancelled(doomed))}
                  onUndo={undo}
                  onRedo={redo}
                  onStyle={(patch) => {
                    if (openCell && editor) styleSelection(editor, patch);
                    else changeSelected((text) => restyle(text, withDefaults(patch)));
                    if (patch.size) warnIfFull();
                  }}
                  onStep={(change) => {
                    if (openCell && editor) stepSelection(editor, openCell.base, change);
                    else changeSelected((text, cell) => resize(text, (run) => resolveRun(run, cell.base).size, change));
                    warnIfFull();
                  }}
                  onAlign={(align) => (openCell && editor ? alignSelection(editor, align) : changeSelected((text) => realign(text, align)))}
                  onClear={() => (openCell && editor ? clearSelection(editor) : changeSelected(clearFormatting))}
                  onFill={(color) => save({ entries: [], sheet: { fills: Object.fromEntries(days.map((day) => [day.key, color])) } })}
                  onSelectAll={selectAll}
                  onAddRow={() => void addRow()}
                  onDetails={() => {
                    close();
                    setDetailsId(entry?.id ?? null);
                  }}
                  canDelete={doomed.length > 0}
                  onDeleteRow={() => remove(doomed)}
                  status={status}
                />
                <div
                  id="engagement-sheet"
                  className="sheet-paper bg-white p-1.5 pb-3 text-black sm:p-6"
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onClick={onClick}
                  onKeyDown={onKeyDown}
                >
                  <SheetTitle sheet={sheet} draw={draw} />
                  {isEmpty ? (
                    <p className="py-6 text-center text-sm">Nothing left upcoming. Past entries are below.</p>
                  ) : (
                    <SheetTable sheet={sheet} draw={draw} />
                  )}
                </div>
                <p className="no-print mt-2 text-sm text-muted">
                  <span className="pointer-coarse:hidden">
                    Select any text to edit it. Enter starts a new line and Tab goes to the next cell. Drag across cells to format them together.
                  </span>
                  <span className="hidden pointer-coarse:inline">Tap any text to edit it, then use the buttons above.</span>{" "}
                  {isOverfull(sheet, measureByTable)
                    ? "This is more than one page holds at a readable size, so it goes on to a second page, with the headings again."
                    : isShrunk(sheet)
                      ? "The space between meetings is made a little tighter so that everything fits on one page. The text stays at full size."
                      : "Everything fits on one page at full size."}
                </p>
              </div>
            </>
          )}

          {past.length > 0 && (
            <div className="no-print mt-4">
              <button type="button" className={`${btn.ghost} min-h-9`} onClick={() => setShowPast((value) => !value)}>
                <History className="h-4 w-4" aria-hidden />
                {showPast ? "Hide" : "Show"} {past.length} completed or past {past.length === 1 ? "entry" : "entries"}
              </button>
              {showPast && <PastSheet past={past} onOpen={(entry) => setShownId(entry.id)} />}
            </div>
          )}
        </div>
      )}

      {downloading && (
        <Sheet title="Download or print" onClose={() => setDownloading(false)}>
          <div className="grid grid-cols-2 gap-3">{files(`${btn.secondary} min-h-14`, () => setDownloading(false))}</div>
        </Sheet>
      )}

      {/* One panel at a time. Closing the people goes back to the meeting they were opened from. */}
      {peopled ? (
        <PeopleEditor key={peopled.id} entry={peopled} onClose={() => setPeopleId(null)} />
      ) : details ? (
        <EngagementDetails key={details.id} entry={details} onClose={() => setDetailsId(null)} />
      ) : adding ? (
        <EngagementDetails onClose={() => setAdding(false)} />
      ) : (
        // Opened from the sheet, or from the search on any tab.
        shown && (
          <MeetingPanel
            entry={shown}
            onClose={() => setShownId(null)}
            onEditPeople={() => setPeopleId(shown.id)}
            onComplete={(done) => complete([shown], done)}
            onCancel={shown.footer ? undefined : (cancelled) => cancel([shown], cancelled)}
            // Closing the form comes back here, as closing the people does.
            onEdit={() => setDetailsId(shown.id)}
          />
        )
      )}
    </div>
  );
}

/** Newest first. Read only, apart from the details of each entry. */
function PastSheet({ past, onOpen }: { past: Engagement[]; onOpen: (entry: Engagement) => void }) {
  const sheet = assembleSheet({ days: groupByDate(past).reverse(), unscheduled: [], footer: [], format: EMPTY_FORMAT, today: null });
  const draw = (cell: SheetCell, className = "") => {
    const entry = past.find((item) => cell.key === `subject:${item.id}`);
    const text = <SheetText text={cell.text} base={cell.base} />;
    const common = { className: `${className} whitespace-pre-wrap break-words`, style: baseStyle(cell.base) };
    return entry ? (
      <button type="button" {...common} className={`${common.className} block w-full hover:underline`} aria-label={`Show ${entry.subject}`} onClick={() => onOpen(entry)}>
        {text}
      </button>
    ) : (
      <div {...common}>{text}</div>
    );
  };
  return (
    <div className="sheet-paper mt-2 bg-white p-1.5 opacity-70 sm:p-6">
      <SheetTable sheet={sheet} draw={draw} />
    </div>
  );
}
