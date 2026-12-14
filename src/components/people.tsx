"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Ban, CalendarDays, Check, ChevronDown, CircleCheck, ClipboardPaste, Clock, Copy, Mail, MapPin, MessageCircle, Pencil, Phone, Plus, UserPlus, Users, Video, X } from "lucide-react";
import { dayLabel } from "@/lib/engagement-sheet";
import { linkService, shortLink, tidyLink } from "@/lib/link";
import { meetingMessage, whatsappLink } from "@/lib/contacts";
import { directory, readNames, tidyPeople } from "@/lib/people";
import type { Engagement, Person } from "@/lib/types";
import { useApp } from "./app-provider";
import { btn, field, Sheet, sheetFooter } from "./ui";

export function Avatar({ name }: { name: string }) {
  const hue = [...name.toLowerCase()].reduce((sum, letter) => sum + letter.charCodeAt(0) * 37, 0) % 360;
  const initials = name
    .split(/\s+/)
    .filter((word) => !/^(mr|mrs|ms|dr|shri|smt)\.?$/i.test(word))
    .slice(0, 2)
    .map((word) => [...word][0])
    .join("");
  return (
    <span
      aria-hidden
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold uppercase text-white"
      style={{ background: `hsl(${hue} 45% 45%)` }}
    >
      {initials || [...name][0]}
    </span>
  );
}

// ---- Looking ----

const asText = (person: Person) => [person.name, person.role, person.phone, person.email].filter(Boolean).join(", ");

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={btn.icon}
      aria-label={label}
      title={label}
      onClick={async () => {
        await navigator.clipboard?.writeText(text).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
    </button>
  );
}

/** Opens WhatsApp with the number, and the message typed in ready to send. */
export function WhatsAppButton({ phone, message, label }: { phone: string; message: string; label: string }) {
  const href = whatsappLink(phone, message);
  if (!href) return null;
  return (
    <a
      className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[#128c4b]/40 px-2.5 text-sm font-medium text-[#0f7a41] transition-colors hover:bg-[#128c4b]/10 pointer-coarse:min-h-11"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      title={label}
    >
      <MessageCircle className="h-4 w-4" aria-hidden /> WhatsApp
    </a>
  );
}

function PersonCard({ person, entry }: { person: Person; entry?: Engagement }) {
  return (
    <li className="flex items-start gap-3 rounded-xl border border-line p-3">
      <Avatar name={person.name} />
      <div className="min-w-0 flex-1">
        <p className="break-words font-medium">{person.name}</p>
        {person.role && <p className="break-words text-sm text-muted">{person.role}</p>}
        <div className="mt-1 flex flex-wrap gap-x-3 text-sm">
          {person.phone && (
            <a className="inline-flex min-h-9 items-center gap-1.5 text-accent underline-offset-4 hover:underline pointer-coarse:min-h-11" href={`tel:${person.phone.replace(/[^+\d]/g, "")}`}>
              <Phone className="h-4 w-4" aria-hidden /> {person.phone}
            </a>
          )}
          {person.email && (
            <a className="inline-flex min-h-9 min-w-0 items-center gap-1.5 break-all text-accent underline-offset-4 hover:underline pointer-coarse:min-h-11" href={`mailto:${person.email}`}>
              <Mail className="h-4 w-4 shrink-0" aria-hidden /> {person.email}
            </a>
          )}
        </div>
      </div>
      {person.phone && (
        <WhatsAppButton phone={person.phone} message={meetingMessage(person.name, entry)} label={`WhatsApp ${person.name} about this meeting`} />
      )}
      <CopyButton text={asText(person)} label={`Copy ${person.name}'s details`} />
    </li>
  );
}

function Detail({ icon: Icon, children }: { icon: typeof Clock; children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-sm">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}

/** Everything about one meeting. Without the two actions it can only be read, as in the history. */
export function MeetingPanel({
  entry,
  onClose,
  onEditPeople,
  onEdit,
  onComplete,
  onCancel,
}: {
  entry: Engagement;
  onClose: () => void;
  onEditPeople?: () => void;
  onEdit?: () => void;
  /** Ticks it off as complete, or puts it back when it already is. */
  onComplete?: (done: boolean) => void;
  /** Cancels it, which strikes it through on the sheet, or takes that back. */
  onCancel?: (cancelled: boolean) => void;
}) {
  const contacts = entry.contacts ?? [];
  const attendees = entry.attendees ?? [];
  const nobody = contacts.length === 0 && attendees.length === 0 && !entry.link;
  return (
    <Sheet title="Meeting" onClose={onClose}>
      <div className="space-y-2">
        <p className="text-base font-semibold">{entry.subject}</p>
        {entry.date && <Detail icon={CalendarDays}>{dayLabel(entry.date, entry.endDate)}</Detail>}
        {entry.time && <Detail icon={Clock}>{entry.time}</Detail>}
        {entry.venue && <Detail icon={MapPin}>{entry.venue}</Detail>}
      </div>

      {entry.link && (
        <section className="mt-5">
          <div className="flex gap-2">
            <a
              className={`${btn.primary} min-h-12 min-w-0 flex-1`}
              href={entry.link}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Video className="h-4 w-4 shrink-0" aria-hidden />
              <span className="truncate">{linkService(entry.link) ? `Join ${linkService(entry.link)}` : "Open meeting link"}</span>
            </a>
            <CopyButton text={entry.link} label="Copy the meeting link" />
          </div>
          <p className="mt-1.5 truncate text-xs text-muted">{shortLink(entry.link)}</p>
        </section>
      )}

      {contacts.length > 0 && (
        <section className="mt-5">
          <h3 className="mb-2 text-sm font-semibold">Contact</h3>
          <ul className="space-y-2">
            {contacts.map((person, index) => (
              <PersonCard key={index} person={person} entry={entry} />
            ))}
          </ul>
        </section>
      )}
      {attendees.length > 0 && (
        <section className="mt-5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Attendees ({attendees.length})</h3>
            <CopyButton text={attendees.map(asText).join("\n")} label="Copy the list of attendees" />
          </div>
          <ul className="space-y-2">
            {attendees.map((person, index) => (
              <PersonCard key={index} person={person} entry={entry} />
            ))}
          </ul>
        </section>
      )}
      {nobody && <p className="mt-5 rounded-xl border border-dashed border-line-strong px-4 py-5 text-center text-sm text-muted">No link, contact or attendees added.</p>}

      {(onEditPeople || onEdit || onComplete || onCancel) && (
        <div className={`${sheetFooter} flex flex-wrap gap-2`}>
          {onComplete && (
            <button type="button" className={`${entry.doneAt ? btn.secondary : btn.primary} min-h-11 max-sm:w-full`} onClick={() => onComplete(!entry.doneAt)}>
              <CircleCheck className="h-4 w-4" aria-hidden /> {entry.doneAt ? "Put back on the sheet" : "Mark complete"}
            </button>
          )}
          {onCancel && (
            <button type="button" className={`${btn.secondary} min-h-11 max-sm:flex-1`} onClick={() => onCancel(!entry.cancelledAt)}>
              <Ban className="h-4 w-4" aria-hidden /> {entry.cancelledAt ? "Not cancelled after all" : "Cancel meeting"}
            </button>
          )}
          {onEditPeople && (
            <button type="button" className={`${btn.secondary} min-h-11 max-sm:flex-1`} onClick={onEditPeople}>
              <UserPlus className="h-4 w-4" aria-hidden /> {nobody ? "Add link, contact or attendees" : "Edit link and people"}
            </button>
          )}
          {onEdit && (
            <button type="button" className={`${btn.secondary} min-h-11 max-sm:flex-1`} onClick={onEdit}>
              <Pencil className="h-4 w-4" aria-hidden /> Edit meeting
            </button>
          )}
        </div>
      )}
    </Sheet>
  );
}

// ---- Editing ----

type Row = Person & { key: number; open: boolean };

let rowKey = 0;
const row = (person: Person, open: boolean): Row => ({ ...person, key: rowKey++, open });

function PersonFields({
  person,
  label,
  known,
  onChange,
  onRemove,
  autoFocus,
}: {
  person: Row;
  label: string;
  known: Person[];
  onChange: (person: Row) => void;
  onRemove: () => void;
  autoFocus?: boolean;
}) {
  /** A name that has been written before brings its number and the rest with it. */
  const rename = (name: string) => {
    const match = known.find((item) => item.name.toLowerCase() === name.trim().toLowerCase());
    if (!match) return onChange({ ...person, name });
    onChange({ ...person, name, role: person.role || match.role, phone: person.phone || match.phone, email: person.email || match.email });
  };
  const keyboard = {
    role: {},
    phone: { inputMode: "tel", autoComplete: "off" },
    email: { inputMode: "email", autoCapitalize: "none", autoCorrect: "off", autoComplete: "off", spellCheck: false },
  } as const;
  const input = (key: "role" | "phone" | "email", placeholder: string, type = "text") => (
    <input
      type={type}
      {...keyboard[key]}
      className={field}
      aria-label={`${label} ${key === "role" ? "designation or organisation" : key}`}
      placeholder={placeholder}
      value={person[key] ?? ""}
      onChange={(event) => onChange({ ...person, [key]: event.target.value })}
    />
  );
  return (
    <li className="space-y-2 rounded-xl border border-line p-2">
      <div className="flex items-center gap-1">
        <input
          className={field}
          aria-label={`${label} name`}
          placeholder="Name"
          list="known-people"
          autoComplete="off"
          data-autofocus={autoFocus || undefined}
          value={person.name}
          onChange={(event) => rename(event.target.value)}
        />
        <button
          type="button"
          className={btn.icon}
          aria-label={`${person.open ? "Hide" : "Show"} phone and email for ${person.name || label}`}
          aria-expanded={person.open}
          title="Phone, email and designation"
          onClick={() => onChange({ ...person, open: !person.open })}
        >
          <ChevronDown className={`h-4 w-4 transition-transform ${person.open ? "rotate-180" : ""}`} aria-hidden />
        </button>
        <button type="button" className={btn.icon} aria-label={`Remove ${person.name || label}`} title="Remove" onClick={onRemove}>
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
      {person.open && (
        <div className="grid gap-2 sm:grid-cols-2">
          {input("phone", "Phone", "tel")}
          {input("email", "Email", "email")}
          <div className="sm:col-span-2">{input("role", "Designation or organisation")}</div>
        </div>
      )}
    </li>
  );
}

const clean = (rows: Row[]) => tidyPeople(rows);

/** Who a meeting is with and who attends. Whatever is typed is saved when the panel is closed. */
export function PeopleEditor({ entry, onClose }: { entry: Engagement; onClose: () => void }) {
  const { engagements, saveSheet } = useApp();
  const known = useMemo(() => directory(engagements), [engagements]);
  // A blank contact is ready to type into; left blank, it is not saved.
  const [contacts, setContacts] = useState<Row[]>(() =>
    (entry.contacts?.length ? entry.contacts : [{ name: "" }]).map((person) => row(person, true))
  );
  const [attendees, setAttendees] = useState<Row[]>(() => (entry.attendees ?? []).map((person) => row(person, false)));
  const [names, setNames] = useState("");
  const [linkText, setLinkText] = useState(entry.link ?? "");
  const [badLink, setBadLink] = useState(false);
  // An online meeting is more likely to want its link than its contact, so the link is asked for first.
  const online = /\b(vc|v\.c\.|virtual|online|video|zoom|meet|teams|webex)\b/i.test(`${entry.venue} ${entry.subject}`);
  const canPaste = typeof navigator !== "undefined" && Boolean(navigator.clipboard?.readText);

  const addNames = () => {
    const added = readNames(names).map((person) => row({ ...known.find((item) => item.name.toLowerCase() === person.name.toLowerCase()), ...person }, false));
    if (added.length > 0) setAttendees((list) => [...list, ...added]);
    setNames("");
  };

  const done = () => {
    const link = tidyLink(linkText);
    if (link === null) return setBadLink(true);
    const patch = { contacts: clean(contacts).slice(0, 20), attendees: tidyPeople([...attendees, ...readNames(names)]).slice(0, 100), link };
    const before = { contacts: tidyPeople(entry.contacts ?? []), attendees: tidyPeople(entry.attendees ?? []), link: entry.link ?? "" };
    if (JSON.stringify(patch) !== JSON.stringify(before)) saveSheet({ entries: [{ id: entry.id, patch }] });
    onClose();
  };

  const change = (set: typeof setContacts, person: Row) => set((list) => list.map((item) => (item.key === person.key ? person : item)));
  const drop = (set: typeof setContacts, person: Row) => set((list) => list.filter((item) => item.key !== person.key));

  return (
    <Sheet title="Link, contact and attendees" onClose={done}>
      <p className="mb-4 line-clamp-2 text-sm text-muted">
        {entry.subject}
        {entry.date && ` · ${dayLabel(entry.date, entry.endDate)}`}
      </p>
      <datalist id="known-people">
        {known.map((person) => (
          <option key={person.name} value={person.name}>
            {[person.role, person.phone].filter(Boolean).join(" · ")}
          </option>
        ))}
      </datalist>

      <section className="mb-4">
        <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
          <Video className="h-4 w-4" aria-hidden /> Meeting link
        </h3>
        <div className="flex gap-2">
          <input
            type="url"
            inputMode="url"
            className={field}
            aria-label="Meeting link"
            aria-invalid={badLink}
            placeholder="Paste a Zoom, Meet or Teams link"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            data-autofocus={(online && !entry.link) || undefined}
            value={linkText}
            onChange={(event) => {
              setLinkText(event.target.value);
              setBadLink(false);
            }}
          />
          {canPaste && !linkText && (
            <button
              type="button"
              className={btn.secondary}
              onClick={async () => {
                const text = await navigator.clipboard.readText().catch(() => "");
                if (text) setLinkText(text.trim());
              }}
            >
              <ClipboardPaste className="h-4 w-4" aria-hidden /> Paste
            </button>
          )}
        </div>
        {badLink && (
          <p role="alert" className="mt-1.5 text-sm text-danger">
            That doesn&apos;t look like a web link. Check it, or clear it to leave it out.
          </p>
        )}
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold">Contact person</h3>
        <ul className="space-y-2">
          {contacts.map((person, index) => (
            <PersonFields
              key={person.key}
              label="Contact"
              person={person}
              known={known}
              autoFocus={!online && index === 0 && !person.name}
              onChange={(next) => change(setContacts, next)}
              onRemove={() => drop(setContacts, person)}
            />
          ))}
        </ul>
        <button type="button" className={`${btn.ghost} mt-1`} onClick={() => setContacts((list) => [...list, row({ name: "" }, true)])}>
          <Plus className="h-4 w-4" aria-hidden /> Another contact
        </button>
      </section>

      <section className="mt-4">
        <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
          <Users className="h-4 w-4" aria-hidden /> Attendees{attendees.length > 0 && ` (${attendees.length})`}
        </h3>
        <ul className="space-y-2">
          {attendees.map((person) => (
            <PersonFields
              key={person.key}
              label="Attendee"
              person={person}
              known={known}
              onChange={(next) => change(setAttendees, next)}
              onRemove={() => drop(setAttendees, person)}
            />
          ))}
        </ul>
        <div className="mt-2 flex gap-2">
          <input
            className={field}
            aria-label="Add attendees"
            placeholder="Type a name, or several with commas"
            list="known-people"
            autoComplete="off"
            value={names}
            onChange={(event) => setNames(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              addNames();
            }}
          />
          <button type="button" className={btn.secondary} onClick={addNames} disabled={!names.trim()}>
            Add
          </button>
        </div>
      </section>

      <p className="mt-4 text-center text-xs text-muted">These stay in the app. They are never printed or downloaded.</p>
      <div className={sheetFooter}>
        <button type="button" className={`${btn.primary} min-h-11 w-full`} onClick={done}>
          Done
        </button>
      </div>
    </Sheet>
  );
}
