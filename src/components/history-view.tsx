"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Printer, Search } from "lucide-react";
import { formatDay } from "@/lib/dates";
import { dayLabel, sheetContent } from "@/lib/engagement-sheet";
import { withPeople, type HistoryDay, type HistoryMatch } from "@/lib/history";
import { fitSheet } from "@/lib/sheet-layout";
import { measureByTable } from "@/lib/sheet-measure";
import type { Engagement } from "@/lib/types";
import { Agenda } from "./agenda";
import { useApp } from "./app-provider";
import { LayoutSwitch } from "./layout-switch";
import { MeetingPanel, PeopleEditor } from "./people";
import { ReadSheet, usePrinting } from "./read-sheet";
import { btn, Empty, field } from "./ui";
import { useLayout } from "./use-tab";

interface DaySummary {
  date: string;
  saved: boolean;
  count: number;
}

/** Reads an address of the app, again whenever the address changes. */
function useJson<T>(url: string | null): { data?: T; failed?: boolean } {
  const [result, setResult] = useState<{ url: string; data?: T; failed?: boolean } | null>(null);
  useEffect(() => {
    if (!url) return;
    let wanted = true;
    fetch(url)
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        return (await response.json()) as T;
      })
      .then((data) => wanted && setResult({ url, data }))
      .catch(() => wanted && setResult({ url, failed: true }));
    return () => {
      wanted = false;
    };
  }, [url]);
  return result && result.url === url ? result : {};
}

const longDay = (date: string) => formatDay(date, { weekday: "short", day: "numeric", month: "short", year: "numeric" });

/** One earlier day's sheet, to be read and printed. */
function DaySheet({
  day,
  entries,
  marked,
  onOpen,
}: {
  day: HistoryDay;
  entries: Engagement[];
  marked: string | null;
  onOpen: (entry: Engagement) => void;
}) {
  const printing = usePrinting();
  const { today } = useApp();
  const asList = useLayout() === "list";
  const sheet = useMemo(
    () => fitSheet(sheetContent(day.entries, day.format, day.date), measureByTable, { fill: printing }),
    [day, printing]
  );
  return (
    <>
      {asList && (
        <div className="no-print sm:hidden">
          <Agenda content={sheetContent(entries, day.format, day.date)} today={today} marked={marked} onOpen={onOpen} />
        </div>
      )}
      <div className={asList ? "max-sm:hidden print:block!" : ""}>
        <ReadSheet sheet={sheet} entries={entries} marked={marked} onOpen={onOpen} />
      </div>
    </>
  );
}

export function HistoryView() {
  const [typed, setTyped] = useState("");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<{ date: string; marked: string | null } | null>(null);
  const [shown, setShown] = useState<Engagement | null>(null);
  const [editingPeople, setEditingPeople] = useState(false);
  const { engagements } = useApp();
  // People noted since the page was read show at once.
  const current = (entry: Engagement) => withPeople(entry, engagements.find((item) => item.id === entry.id));
  const live = shown && engagements.find((item) => item.id === shown.id);

  // Searching waits for a pause in typing.
  useEffect(() => {
    const timer = setTimeout(() => setQuery(typed.trim()), 250);
    return () => clearTimeout(timer);
  }, [typed]);

  const list = useJson<{ days: DaySummary[] }>("/api/history");
  const search = useJson<{ matches: HistoryMatch[] }>(query ? `/api/history?q=${encodeURIComponent(query)}` : null);
  const days = list.data?.days;
  const date = picked?.date ?? days?.[0]?.date ?? null;
  const opened = useJson<{ day: HistoryDay }>(date ? `/api/history/${date}` : null);

  // Brings the day picked into the middle of the strip of days that narrower screens have, without moving the page.
  const strip = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const days = strip.current;
    const picked = days?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!days || !picked) return;
    const from = picked.getBoundingClientRect().left - days.getBoundingClientRect().left;
    days.scrollLeft += from - (days.clientWidth - picked.offsetWidth) / 2;
  }, [date, query]);

  if (list.failed) return <Empty title="History couldn't be loaded">Check your connection and open this tab again.</Empty>;
  if (!days) return <p className="py-10 text-center text-sm text-muted">Loading history…</p>;
  if (days.length === 0) {
    return (
      <Empty title="No earlier days yet">
        <p>Each day&rsquo;s sheet is kept from now on and appears here from the next day.</p>
      </Empty>
    );
  }

  const row = (active: boolean) =>
    `block w-full rounded-lg px-3 py-2 text-left text-sm transition-colors ${active ? "bg-accent text-on-accent" : "hover:bg-raised"}`;

  return (
    <div className="flex flex-col gap-4 min-[960px]:grid min-[960px]:grid-cols-[280px_minmax(0,1fr)] min-[960px]:items-start min-[960px]:gap-6 print:block">
      <aside className="no-print rounded-2xl border border-line bg-surface p-3 min-[960px]:sticky min-[960px]:top-4">
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" aria-hidden />
          <input
            type="search"
            className={`${field} pl-9`}
            aria-label="Search history"
            placeholder="Search meeting, venue, person…"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        </label>
        <label className="mt-2 flex items-center gap-2 whitespace-nowrap text-sm text-muted">
          <CalendarDays className="h-4 w-4 shrink-0" aria-hidden />
          Go to
          <input
            type="date"
            className={field}
            aria-label="Go to a day"
            value={date ?? ""}
            min={days.at(-1)!.date}
            max={days[0].date}
            onChange={(event) => {
              // A day with nothing on it opens the nearest earlier one.
              const found = days.find((day) => day.date <= event.target.value);
              if (found) setPicked({ date: found.date, marked: null });
              setTyped("");
              setQuery("");
            }}
          />
        </label>

        {/* Narrower screens show the days side by side, so that the sheet of the one picked is in view. */}
        <div className="mt-3 max-h-64 overflow-y-auto min-[960px]:max-h-[calc(100dvh-14rem)]">
          {query ? (
            !search.data ? (
              <p className="px-3 py-2 text-sm text-muted">{search.failed ? "Search didn't work. Try again." : "Searching…"}</p>
            ) : search.data.matches.length === 0 ? (
              <p className="px-3 py-2 text-sm text-muted">Nothing found for &ldquo;{query}&rdquo;.</p>
            ) : (
              <ul className="space-y-1">
                {search.data.matches.map(({ entry, day }) => {
                  const active = picked?.marked === entry.id;
                  return (
                    <li key={entry.id}>
                      <button
                        type="button"
                        className={row(active)}
                        onClick={() => {
                          setPicked({ date: day, marked: entry.id });
                          setShown(entry);
                        }}
                      >
                        <span className="line-clamp-2 font-medium">{entry.subject}</span>
                        <span className={`block text-xs ${active ? "" : "text-muted"}`}>
                          {[entry.date ? dayLabel(entry.date, entry.endDate) : "No date", entry.venue].filter(Boolean).join(" · ")}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )
          ) : (
            <ul ref={strip} className="flex gap-2 overflow-x-auto pb-1 min-[960px]:block min-[960px]:space-y-1 min-[960px]:overflow-visible min-[960px]:pb-0">
              {days.map((day) => (
                <li key={day.date} className="shrink-0">
                  <button
                    type="button"
                    className={`${row(day.date === date)} max-[959px]:border max-[959px]:border-line`}
                    aria-current={day.date === date}
                    onClick={() => setPicked({ date: day.date, marked: null })}
                  >
                    <span className="font-medium">{longDay(day.date)}</span>
                    <span className={`block text-xs ${day.date === date ? "" : "text-muted"}`}>
                      {day.count} {day.count === 1 ? "entry" : "entries"}
                      {!day.saved && " · that day's meetings only"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>

      <div className="min-w-0">
        <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold max-sm:w-full">{date && `Sheet of ${longDay(date)}`}</h2>
          <LayoutSwitch />
          <button type="button" className={btn.secondary} onClick={() => window.print()} disabled={!opened.data}>
            <Printer className="h-4 w-4" aria-hidden /> Print
          </button>
        </div>
        <div className="sheet-column">
          {opened.data ? (
            <DaySheet day={opened.data.day} entries={opened.data.day.entries.map(current)} marked={picked?.marked ?? null} onOpen={setShown} />
          ) : (
            <p className="py-10 text-center text-sm text-muted">{opened.failed ? "That day couldn't be loaded." : "Loading…"}</p>
          )}
        </div>
      </div>

      {live && editingPeople ? (
        <PeopleEditor entry={live} onClose={() => setEditingPeople(false)} />
      ) : (
        shown && <MeetingPanel entry={current(shown)} onClose={() => setShown(null)} onEditPeople={live ? () => setEditingPeople(true) : undefined} />
      )}
    </div>
  );
}
