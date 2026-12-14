"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Mail, Pencil, Phone, Plus, Search, Trash2, UserPlus, X } from "lucide-react";
import { formatPhone, meetingMessage, searchContacts, type Contact } from "@/lib/contacts";
import { compareEngagements, isOver } from "@/lib/engagement-logic";
import { clockAt, formatDay } from "@/lib/dates";
import type { Engagement } from "@/lib/types";
import { useApp } from "./app-provider";
import { Avatar, MeetingPanel, WhatsAppButton } from "./people";
import { btn, Empty, field, Sheet, sheetFooter } from "./ui";

async function call<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "That didn't save. Check your connection and try again.");
  return data as T;
}

const shortDay = (date: string) => formatDay(date, { weekday: "short", day: "numeric", month: "short" });

/** The meetings someone was noted on that are still on the app, the next one first, then the latest past one. */
function meetingsOf(contact: Contact, engagements: Engagement[]): { upcoming: Engagement[]; past: Engagement[] } {
  const now = clockAt();
  const theirs = engagements.filter((entry) => !entry.deletedAt && !entry.footer && contact.engagementIds.includes(entry.id)).sort(compareEngagements);
  return {
    upcoming: theirs.filter((entry) => !isOver(entry, now) && !entry.cancelledAt),
    past: theirs.filter((entry) => isOver(entry, now) || entry.cancelledAt).reverse(),
  };
}

type Draft = { name: string; role: string; phones: string; emails: string };

const toDraft = (contact?: Contact): Draft => ({
  name: contact?.name ?? "",
  role: contact?.role ?? "",
  phones: contact?.phones.map(formatPhone).join(", ") ?? "",
  emails: contact?.emails.join(", ") ?? "",
});

const split = (text: string) =>
  text
    .split(/[,;\n]/)
    .map((item) => item.trim())
    .filter(Boolean);

function ContactForm({ contact, onSaved, onClose }: { contact?: Contact; onSaved: () => void; onClose: () => void }) {
  const [initial] = useState(() => toDraft(contact));
  const [draft, setDraft] = useState(initial);
  const changed = (Object.keys(draft) as (keyof Draft)[]).some((key) => draft[key].trim() !== initial[key].trim());
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const edit = (change: Partial<Draft>) => {
    setDraft((value) => ({ ...value, ...change }));
    setError("");
  };

  const save = async () => {
    if (!draft.name.trim() || saving) return;
    setSaving(true);
    try {
      const body = { name: draft.name.trim(), role: draft.role.trim(), phones: split(draft.phones), emails: split(draft.emails) };
      if (contact) await call(`/api/contacts/${contact.id}`, "PATCH", body);
      else await call("/api/contacts", "POST", body);
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!contact) return;
    setSaving(true);
    try {
      await call(`/api/contacts/${contact.id}`, "DELETE");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  };

  const row = (key: keyof Draft, label: string, placeholder: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      <input className={field} placeholder={placeholder} value={draft[key]} onChange={(event) => edit({ [key]: event.target.value })} {...props} />
    </label>
  );

  return (
    <Sheet
      title={contact ? "Edit contact" : "New contact"}
      onClose={onClose}
      canClose={() => !changed || window.confirm(contact ? "Discard the changes to this contact?" : "Discard this new contact?")}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="space-y-4">
          {row("name", "Name", "Full name", { maxLength: 100, "data-autofocus": true } as React.InputHTMLAttributes<HTMLInputElement>)}
          {row("role", "Designation or organisation", "e.g. Joint Secretary, Finance", { maxLength: 120 })}
          {row("phones", "Phone numbers", "+91 98765 43210, several with commas", { type: "tel", inputMode: "tel", autoComplete: "off" })}
          {row("emails", "Email addresses", "name@example.com, several with commas", {
            type: "text",
            inputMode: "email",
            autoCapitalize: "none",
            autoCorrect: "off",
            autoComplete: "off",
            spellCheck: false,
          })}
          <p className="text-xs text-muted">A number without a country code is taken to be Indian (+91).</p>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
        </div>
        <div className={`${sheetFooter} flex flex-wrap gap-2`}>
          <button type="submit" className={`${btn.primary} min-h-11 flex-1`} disabled={!draft.name.trim() || saving}>
            {contact ? "Save" : "Add contact"}
          </button>
          {contact &&
            (confirming ? (
              <button type="button" className={`${btn.danger} min-h-11`} disabled={saving} onClick={remove}>
                <Trash2 className="h-4 w-4" aria-hidden /> Yes, delete
              </button>
            ) : (
              <button type="button" className={`${btn.danger} min-h-11`} onClick={() => setConfirming(true)}>
                <Trash2 className="h-4 w-4" aria-hidden /> Delete
              </button>
            ))}
        </div>
      </form>
    </Sheet>
  );
}

function ContactCard({
  contact,
  engagements,
  onEdit,
  onOpenMeeting,
}: {
  contact: Contact;
  engagements: Engagement[];
  onEdit: () => void;
  onOpenMeeting: (entry: Engagement) => void;
}) {
  const { upcoming, past } = meetingsOf(contact, engagements);
  // A message is about the next meeting with them, or else the last one.
  const about = upcoming[0] ?? past[0] ?? null;
  const shown = [...upcoming, ...past.slice(0, 2)];
  return (
    <li className="rounded-xl border border-line bg-surface p-3">
      <div className="flex items-start gap-3">
        <Avatar name={contact.name} />
        <div className="min-w-0 flex-1">
          <p className="break-words font-medium">{contact.name}</p>
          {contact.role && <p className="break-words text-sm text-muted">{contact.role}</p>}
        </div>
        <button type="button" className={btn.icon} aria-label={`Edit ${contact.name}`} title="Edit" onClick={onEdit}>
          <Pencil className="h-4 w-4" aria-hidden />
        </button>
      </div>
      <ul className="mt-2 space-y-0.5 pl-12 text-sm">
        {contact.phones.map((phone) => (
          <li key={phone} className="flex items-center gap-1">
            <a
              className="inline-flex min-h-9 min-w-0 flex-1 items-center gap-1.5 text-accent underline-offset-4 hover:underline pointer-coarse:min-h-11"
              href={`tel:+${phone}`}
            >
              <Phone className="h-4 w-4 shrink-0" aria-hidden /> {formatPhone(phone)}
            </a>
            <WhatsAppButton
              phone={phone}
              message={meetingMessage(contact.name, about)}
              label={about ? `WhatsApp ${contact.name} about ${about.subject}` : `WhatsApp ${contact.name}`}
            />
          </li>
        ))}
        {contact.emails.map((email) => (
          <li key={email}>
            <a
              className="inline-flex min-h-9 min-w-0 items-center gap-1.5 break-all text-accent underline-offset-4 hover:underline pointer-coarse:min-h-11"
              href={`mailto:${email}`}
            >
              <Mail className="h-4 w-4 shrink-0" aria-hidden /> {email}
            </a>
          </li>
        ))}
      </ul>
      {shown.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5 pl-12">
          {shown.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                className={`inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-md border border-line px-2 text-left text-xs hover:bg-raised ${
                  upcoming.includes(entry) ? "text-ink" : "text-muted"
                }`}
                onClick={() => onOpenMeeting(entry)}
              >
                <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span className="truncate">
                  {[entry.date && shortDay(entry.date), entry.time, entry.subject].filter(Boolean).join(" · ")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** Everyone saved from notes and meetings, or added by hand, to search, call, email or WhatsApp. */
export function ContactsView() {
  const { engagements, notify } = useApp();
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Contact | "new" | null>(null);
  const [meeting, setMeeting] = useState<Engagement | null>(null);
  const [version, setVersion] = useState(0);

  // Read again when meetings are added or people are noted on them, since that can add to the book.
  const changes = engagements.reduce((latest, entry) => (entry.updatedAt > latest ? entry.updatedAt : latest), "") + engagements.length;
  useEffect(() => {
    let wanted = true;
    call<{ contacts: Contact[] }>("/api/contacts")
      .then(({ contacts }) => {
        if (!wanted) return;
        setContacts(contacts);
        setFailed(false);
      })
      .catch(() => wanted && setFailed(true));
    return () => {
      wanted = false;
    };
  }, [changes, version]);

  // Meetings are searched by their subject too, so "Advisor" or "budget review" both find people.
  const subjects = useMemo(() => new Map(engagements.map((entry) => [entry.id, `${entry.subject} ${entry.venue}`])), [engagements]);
  const found = useMemo(
    () => searchContacts(contacts ?? [], query, (contact) => contact.engagementIds.map((id) => subjects.get(id) ?? "").join(" ")),
    [contacts, query, subjects]
  );

  const refresh = () => setVersion((value) => value + 1);

  return (
    <div className="no-print space-y-4">
      <div className="flex gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Search contacts</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            type="text"
            enterKeyHint="search"
            autoComplete="off"
            className={`${field} pl-9 pr-10`}
            placeholder="Search name, number, email, role"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {query && (
            <button type="button" className={`${btn.icon} absolute right-0 top-0`} aria-label="Clear the search" onClick={() => setQuery("")}>
              <X className="h-4 w-4" aria-hidden />
            </button>
          )}
        </label>
        <button type="button" className={btn.primary} onClick={() => setEditing("new")}>
          <Plus className="h-4 w-4" aria-hidden /> <span className="max-sm:sr-only">Add contact</span>
        </button>
      </div>

      {failed && !contacts && <Empty title="Contacts couldn't be loaded">Check your connection and open this tab again.</Empty>}
      {!failed && !contacts && <p className="py-10 text-center text-sm text-muted">Loading contacts…</p>}
      {contacts && contacts.length === 0 && (
        <Empty title="No contacts yet">
          <p>
            Add a note with someone&rsquo;s name and number, such as &ldquo;+91 98765 43210 Anil Mehta, Joint Secretary. Will meet tomorrow at
            1030&rdquo;, and they are saved here along with the meeting. People given a number on a meeting are saved too.
          </p>
          <button type="button" className={`${btn.secondary} mt-3`} onClick={() => setEditing("new")}>
            <UserPlus className="h-4 w-4" aria-hidden /> Add a contact
          </button>
        </Empty>
      )}
      {contacts && contacts.length > 0 && (
        <>
          <p className="text-sm text-muted">
            {query ? `${found.length} of ${contacts.length} contacts` : `${contacts.length} ${contacts.length === 1 ? "contact" : "contacts"}`}
          </p>
          {found.length === 0 ? (
            <Empty title="Nobody matches that">Try part of the name, the last digits of a number, or a designation.</Empty>
          ) : (
            <ul className="grid gap-2 md:grid-cols-2">
              {found.map((contact) => (
                <ContactCard
                  key={contact.id}
                  contact={contact}
                  engagements={engagements}
                  onEdit={() => setEditing(contact)}
                  onOpenMeeting={setMeeting}
                />
              ))}
            </ul>
          )}
        </>
      )}

      {editing && (
        <ContactForm
          contact={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            refresh();
            notify(editing === "new" ? "Contact saved" : "Contact updated");
          }}
        />
      )}
      {meeting && <MeetingPanel entry={engagements.find((entry) => entry.id === meeting.id) ?? meeting} onClose={() => setMeeting(null)} />}
    </div>
  );
}
