"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import type { Contact } from "@/lib/contacts";
import { clockAt, formatDay } from "@/lib/dates";
import { EMPTY_RESULTS, monthOf, searchEverything, type MeetingHit, type MeetingState } from "@/lib/search";
import type { Engagement } from "@/lib/types";
import { useApp } from "./app-provider";
import { Avatar } from "./people";
import { field } from "./ui";

const STATE: Record<MeetingState, { label: string; look: string } | null> = {
  today: { label: "Today", look: "bg-warn-soft text-warn" },
  upcoming: null,
  unscheduled: { label: "No date yet", look: "bg-raised text-muted" },
  completed: { label: "Completed", look: "bg-good-soft text-good" },
  cancelled: { label: "Cancelled", look: "bg-danger-soft text-danger" },
  past: { label: "Held", look: "bg-raised text-muted" },
};

const longDay = (date: string) => formatDay(date, { day: "numeric", month: "short", year: "numeric" });
const monthTitle = (month: string) => formatDay(`${month}-01`, { month: "long", year: "numeric" });

/** The contact book, read when the search is first used and again each time it is gone back to. */
function useContacts(): [Contact[], () => void] {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const reading = useRef(false);
  const read = useCallback(() => {
    if (reading.current) return;
    reading.current = true;
    fetch("/api/contacts")
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { contacts?: Contact[] } | null) => data?.contacts && setContacts(data.contacts))
      .catch(() => {
        // Without the book, meetings are still found by the people noted on them.
      })
      .finally(() => {
        reading.current = false;
      });
  }, []);
  return [contacts, read];
}

function Row({ hit, onOpen }: { hit: MeetingHit; onOpen: () => void }) {
  const { entry, state } = hit;
  const chip = STATE[state];
  const people = [...(entry.contacts ?? []), ...(entry.attendees ?? [])].map((person) => person.name).filter(Boolean);
  return (
    <li>
      <button
        type="button"
        className="flex w-full items-start gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-raised focus-visible:bg-raised"
        onClick={onOpen}
      >
        <span className="w-20 shrink-0 sm:w-24 pt-0.5 text-xs font-medium text-muted">
          {entry.date ? (
            <>
              <span className="block text-ink">{formatDay(entry.date, { weekday: "short", day: "numeric", month: "short" })}</span>
              {formatDay(entry.date, { year: "numeric" })}
              {entry.endDate && <span className="block">to {formatDay(entry.endDate, { day: "numeric", month: "short" })}</span>}
            </>
          ) : (
            "No date"
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block font-medium ${state === "cancelled" ? "line-through decoration-1" : ""}`}>{entry.subject}</span>
          <span className="block text-xs text-muted">{[entry.time, entry.venue].filter(Boolean).join(" · ")}</span>
          {people.length > 0 && <span className="line-clamp-1 block text-xs text-muted">With {people.join(", ")}</span>}
        </span>
        {chip && <span className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-medium ${chip.look}`}>{chip.label}</span>}
      </button>
    </li>
  );
}

/**
 * One search across every meeting, past and to come: type a meeting's name, a venue, a person or any word, and
 * see when it is next and every time it was held before, newest first.
 */
export function GlobalSearch({ onOpen }: { onOpen: (entry: Engagement) => void }) {
  const { engagements } = useApp();
  const [contacts, readContacts] = useContacts();
  const [typed, setTyped] = useState("");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(typed.trim()), 120);
    return () => clearTimeout(timer);
  }, [typed]);

  // "/" or Ctrl+K from anywhere goes to the search; a click outside it puts the results away.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const typing = target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
      const shortcut = ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") || (event.key === "/" && !typing);
      if (!shortcut || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      input.current?.focus();
      input.current?.select();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, []);

  const results = useMemo(
    () => (query ? searchEverything(engagements, contacts, query, clockAt()) : EMPTY_RESULTS),
    [engagements, contacts, query]
  );
  const months = useMemo(() => {
    const groups: { month: string; hits: MeetingHit[] }[] = [];
    for (const hit of results.past) {
      const month = monthOf(hit.entry.date);
      if (groups.at(-1)?.month !== month) groups.push({ month, hits: [] });
      groups.at(-1)!.hits.push(hit);
    }
    return groups;
  }, [results.past]);

  const held = results.past.filter((hit) => hit.state !== "cancelled" && hit.entry.date);
  const found = results.upcoming.length + results.past.length;
  const show = (entry: Engagement) => {
    setOpen(false);
    onOpen(entry);
  };

  return (
    <div ref={box} className="no-print relative">
      <label className="relative block">
        <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" aria-hidden />
        <input
          ref={input}
          type="search"
          role="combobox"
          aria-expanded={open && Boolean(query)}
          aria-controls="global-search-results"
          aria-label="Search all meetings"
          className={`${field} pl-9 pr-9 [&::-webkit-search-cancel-button]:hidden`}
          placeholder="Search all meetings: name, venue, person, date…"
          value={typed}
          onFocus={() => {
            setOpen(true);
            readContacts();
          }}
          onChange={(event) => {
            setTyped(event.target.value);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.stopPropagation();
            if (open && typed) setOpen(false);
            else {
              setTyped("");
              event.currentTarget.blur();
            }
          }}
        />
        {typed ? (
          <button
            type="button"
            aria-label="Clear search"
            className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-md text-muted hover:text-ink"
            onClick={() => {
              setTyped("");
              setQuery("");
              input.current?.focus();
            }}
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        ) : (
          <kbd className="pointer-events-none absolute right-2.5 top-2.5 rounded border border-line px-1.5 text-xs text-muted max-sm:hidden">/</kbd>
        )}
      </label>

      {open && query && (
        <div
          id="global-search-results"
          role="region"
          aria-label="Search results"
          className="absolute inset-x-0 top-full z-30 mt-2 max-h-[min(70vh,640px)] overflow-y-auto rounded-2xl border border-line bg-surface p-2 shadow-lg"
        >
          {found === 0 && results.contacts.length === 0 ? (
            <p className="px-3 py-4 text-sm text-muted">Nothing found for &ldquo;{query}&rdquo;.</p>
          ) : (
            <>
              <p className="px-3 pb-2 pt-1 text-xs text-muted">
                {found} {found === 1 ? "meeting" : "meetings"}
                {held.length > 0 &&
                  ` · held ${held.length} ${held.length === 1 ? "time" : "times"}, ${
                    held.length === 1
                      ? `on ${longDay(held[0].entry.date!)}`
                      : `from ${longDay(held.at(-1)!.entry.date!)} to ${longDay(held[0].entry.date!)}`
                  }`}
                {results.upcoming[0]?.entry.date && ` · next on ${longDay(results.upcoming[0].entry.date)}`}
              </p>

              {results.contacts.length > 0 && (
                <section className="mb-2">
                  <h3 className="px-3 py-1 text-xs font-semibold uppercase tracking-wide text-muted">People</h3>
                  <ul className="flex flex-wrap gap-2 px-3 py-1">
                    {results.contacts.map(({ contact, meetings, last, next }) => (
                      <li key={contact.id}>
                        <button
                          type="button"
                          className="flex items-center gap-2 rounded-xl border border-line px-2 py-1.5 text-left text-sm hover:bg-raised"
                          title={`Show meetings with ${contact.name}`}
                          onClick={() => {
                            setTyped(contact.name);
                            setQuery(contact.name);
                          }}
                        >
                          <Avatar name={contact.name} />
                          <span>
                            <span className="block font-medium">{contact.name}</span>
                            <span className="block text-xs text-muted">
                              {[
                                `${meetings} ${meetings === 1 ? "meeting" : "meetings"}`,
                                last && `last ${longDay(last)}`,
                                next && `next ${formatDay(next, { day: "numeric", month: "short" })}`,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {results.upcoming.length > 0 && (
                <section className="mb-2">
                  <h3 className="px-3 py-1 text-xs font-semibold uppercase tracking-wide text-muted">Coming up</h3>
                  <ul>
                    {results.upcoming.map((hit) => (
                      <Row key={hit.entry.id} hit={hit} onOpen={() => show(hit.entry)} />
                    ))}
                  </ul>
                </section>
              )}

              {months.map(({ month, hits }) => (
                <section key={month || "none"} className="mb-2">
                  <h3 className="px-3 py-1 text-xs font-semibold uppercase tracking-wide text-muted">
                    {month ? monthTitle(month) : "Past, with no date"}
                  </h3>
                  <ul>
                    {hits.map((hit) => (
                      <Row key={hit.entry.id} hit={hit} onOpen={() => show(hit.entry)} />
                    ))}
                  </ul>
                </section>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
