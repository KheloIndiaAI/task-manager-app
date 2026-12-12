"use client";

import { Circle, MapPin, Phone, UserPlus, Users, Video } from "lucide-react";
import { addDays } from "@/lib/dates";
import { dayLabel, SUBJECT_COLOR, UNSCHEDULED_HEADING, type SheetContent } from "@/lib/engagement-sheet";
import { linkService, shortLink } from "@/lib/link";
import type { Engagement } from "@/lib/types";

const side = "flex w-14 shrink-0 items-center justify-center border-l border-line text-accent active:bg-accent-soft";

/** Who is noted on a meeting, in a few words. */
function peopleLine({ contacts = [], attendees = [] }: Engagement): string {
  const names = [...contacts, ...attendees].map((person) => person.name);
  return names.length > 2 ? `${names[0]} +${names.length - 1}` : names.join(", ");
}

function Meeting({
  entry,
  marked,
  onOpen,
  onPeople,
  onComplete,
}: {
  entry: Engagement;
  marked: boolean;
  onOpen: (entry: Engagement) => void;
  onPeople?: (entry: Engagement) => void;
  onComplete?: (entry: Engagement) => void;
}) {
  const people = peopleLine(entry);
  const phone = entry.contacts?.find((person) => person.phone);
  return (
    <li className={`flex overflow-hidden rounded-xl border bg-surface ${marked ? "border-accent ring-2 ring-accent" : "border-line"}`}>
      {onComplete && (
        <button
          type="button"
          className="group flex w-12 shrink-0 items-center justify-center text-line-strong active:bg-accent-soft"
          aria-label={`Mark complete: ${entry.subject}`}
          onClick={() => onComplete(entry)}
        >
          <Circle className="h-6 w-6 group-active:text-accent" aria-hidden />
        </button>
      )}
      <button type="button" className={`min-w-0 flex-1 py-3 pr-3.5 text-left active:bg-raised ${onComplete ? "pl-0.5" : "pl-3.5"}`} onClick={() => onOpen(entry)}>
        {entry.time && <span className="block text-xs font-semibold text-muted">{entry.time}</span>}
        <span
          className={`block break-words font-semibold leading-snug ${entry.cancelledAt ? "line-through opacity-60" : ""}`}
          style={{ color: SUBJECT_COLOR[entry.tone] }}
        >
          {entry.subject}
        </span>
        {entry.cancelledAt && <span className="mt-0.5 block text-xs font-semibold uppercase tracking-wide text-muted">Cancelled</span>}
        {entry.venue && (
          <span className="mt-1 flex items-start gap-1.5 text-sm text-muted">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 break-words">{entry.venue}</span>
          </span>
        )}
        {entry.link && (
          <span className="mt-1 flex items-center gap-1.5 text-sm text-accent-ink">
            <Video className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 truncate">{linkService(entry.link) ?? shortLink(entry.link)}</span>
          </span>
        )}
        {people && (
          <span className="mt-1 flex items-center gap-1.5 text-sm text-accent-ink">
            <Users className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 truncate">{people}</span>
          </span>
        )}
      </button>
      {onPeople ? (
        <button type="button" className={side} aria-label={`Link, contact and attendees: ${entry.subject}`} onClick={() => onPeople(entry)}>
          <UserPlus className="h-5 w-5" aria-hidden />
        </button>
      ) : (
        <>
          {entry.link && (
            <a className={side} href={entry.link} target="_blank" rel="noopener noreferrer" aria-label={`Join ${entry.subject}`}>
              <Video className="h-5 w-5" aria-hidden />
            </a>
          )}
          {phone?.phone && (
            <a className={side} href={`tel:${phone.phone.replace(/[^+\d]/g, "")}`} aria-label={`Call ${phone.name}`}>
              <Phone className="h-5 w-5" aria-hidden />
            </a>
          )}
        </>
      )}
    </li>
  );
}

/** What the sheet holds, as a list a phone can show at a readable size. */
export function Agenda({
  content,
  today,
  marked,
  onOpen,
  onPeople,
  onComplete,
  onFooter,
}: {
  content: SheetContent;
  today: string;
  /** A meeting to pick out, such as one that was searched for. */
  marked?: string | null;
  onOpen: (entry: Engagement) => void;
  /** Gives each meeting a button for its link, contact and attendees, instead of ones to join and call. */
  onPeople?: (entry: Engagement) => void;
  /** Gives each meeting a tick to take it off the sheet as complete. */
  onComplete?: (entry: Engagement) => void;
  /** Lets footer lines be opened. */
  onFooter?: (entry: Engagement) => void;
}) {
  const near = (date: string) => (date === today ? "Today" : date === addDays(today, 1) ? "Tomorrow" : null);
  const groups = [
    ...content.days.map(({ date, entries }) => ({
      key: `${date}..${entries[0].endDate ?? ""}`,
      title: [near(date), dayLabel(date, entries[0].endDate)].filter(Boolean).join(" · "),
      entries,
    })),
    ...(content.unscheduled.length > 0 ? [{ key: "unscheduled", title: UNSCHEDULED_HEADING, entries: content.unscheduled }] : []),
  ];

  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <section key={group.key}>
          <h3 className="sticky top-0 z-10 -mx-1 bg-page px-1 py-1.5 text-sm font-semibold">{group.title}</h3>
          <ul className="space-y-2">
            {group.entries.map((entry) => (
              <Meeting key={entry.id} entry={entry} marked={marked === entry.id} onOpen={onOpen} onPeople={onPeople} onComplete={onComplete} />
            ))}
          </ul>
        </section>
      ))}
      {content.footer.length > 0 && (
        <section aria-label="Footer" className="rounded-xl bg-[#e4e4e7] p-1.5 text-sm font-medium">
          <ul>
            {content.footer.map((entry) => (
              <li key={entry.id}>
                {onFooter ? (
                  <button type="button" className="min-h-11 w-full break-words rounded-lg px-2 text-left active:bg-white" onClick={() => onFooter(entry)}>
                    {entry.subject}
                  </button>
                ) : (
                  <p className="break-words px-2 py-1.5">{entry.subject}</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
