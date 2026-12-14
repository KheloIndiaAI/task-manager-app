import { formatPhone, searchContacts, type Contact } from "./contacts";
import type { Clock } from "./dates";
import { compareEngagements, isOver } from "./engagement-logic";
import { haystack } from "./history";
import type { Engagement } from "./types";

/** Where a meeting stands: still to come (today or later), or over, and how it ended. */
export type MeetingState = "today" | "upcoming" | "unscheduled" | "completed" | "cancelled" | "past";

export interface MeetingHit {
  entry: Engagement;
  state: MeetingState;
}

export interface ContactHit {
  contact: Contact;
  /** Their meetings still on the app. */
  meetings: number;
  /** The day of their latest meeting that is over, and of their next one. */
  last: string | null;
  next: string | null;
}

export interface SearchResults {
  /** The soonest first, then those with no date yet. */
  upcoming: MeetingHit[];
  /** The latest first: the history of when they were held. */
  past: MeetingHit[];
  contacts: ContactHit[];
}

export const EMPTY_RESULTS: SearchResults = { upcoming: [], past: [], contacts: [] };

/** How many of each kind are shown, so a one-letter search stays quick. */
const LIMIT = 150;

export function stateOf(entry: Engagement, now: Clock): MeetingState {
  if (isOver(entry, now)) return entry.doneAt ? "completed" : entry.cancelledAt ? "cancelled" : "past";
  if (entry.cancelledAt) return "cancelled";
  if (!entry.date) return "unscheduled";
  return entry.date <= now.today ? "today" : "upcoming";
}

const words = (query: string) => query.toLowerCase().split(/\s+/).filter(Boolean);

/**
 * Every meeting, past or to come, that holds every word typed: in its subject, venue, time, date, link, the
 * people noted on it, or the contacts in the book filed under it. Footer lines are notes, not meetings, so are
 * left out, as are deleted rows. Contacts whose details match are listed too, with when they were last met.
 */
export function searchEverything(engagements: Engagement[], contacts: Contact[], query: string, now: Clock): SearchResults {
  const typed = words(query);
  if (typed.length === 0) return EMPTY_RESULTS;
  const meetings = engagements.filter((entry) => !entry.deletedAt && !entry.footer);
  const live = contacts.filter((contact) => !contact.deletedAt);

  // What the contact book knows about the people of each meeting, so "Anil" finds his meetings even when the
  // meeting only says "Secretary, Sports".
  const known = new Map<string, string[]>();
  for (const contact of live) {
    const about = [contact.name, contact.role, ...contact.phones.map(formatPhone), ...contact.phones, ...contact.emails].join(" ");
    for (const id of contact.engagementIds) known.set(id, [...(known.get(id) ?? []), about]);
  }

  const upcoming: MeetingHit[] = [];
  const past: MeetingHit[] = [];
  for (const entry of meetings) {
    const text = `${haystack(entry)} ${(known.get(entry.id) ?? []).join(" ").toLowerCase()}`;
    if (!typed.every((word) => text.includes(word))) continue;
    const state = stateOf(entry, now);
    (isOver(entry, now) ? past : upcoming).push({ entry, state });
  }
  upcoming.sort((a, b) => compareEngagements(a.entry, b.entry));
  past.sort((a, b) => compareEngagements(b.entry, a.entry));

  const byId = new Map(meetings.map((entry) => [entry.id, entry]));
  const people = searchContacts(live, query).map((contact): ContactHit => {
    const theirs = contact.engagementIds.flatMap((id) => byId.get(id) ?? []).sort(compareEngagements);
    const over = theirs.filter((entry) => isOver(entry, now) && entry.date);
    const ahead = theirs.filter((entry) => !isOver(entry, now) && !entry.cancelledAt && entry.date);
    return { contact, meetings: theirs.length, last: over.at(-1)?.date ?? null, next: ahead[0]?.date ?? null };
  });
  people.sort((a, b) => (b.last ?? b.next ?? "").localeCompare(a.last ?? a.next ?? "") || a.contact.name.localeCompare(b.contact.name));

  return { upcoming: upcoming.slice(0, LIMIT), past: past.slice(0, LIMIT), contacts: people.slice(0, 20) };
}

/** "December 2026": what the history of past meetings is grouped under. */
export function monthOf(date: string | null): string {
  return date ? date.slice(0, 7) : "";
}
