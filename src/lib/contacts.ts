import { formatDay } from "./dates";
import type { Engagement, Person } from "./types";

/** Someone kept in the contact book, with every number and email address known for them. */
export interface Contact {
  id: string;
  name: string;
  /** Designation or organisation. */
  role: string;
  /** Digits only, with the country code: "919876543210". */
  phones: string[];
  /** Lower case. */
  emails: string[];
  /** The meetings they were noted on. */
  engagementIds: string[];
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** What is learnt about someone from a note or a meeting, before it is put in the book. */
export interface ContactInput {
  name: string;
  role?: string;
  phones?: string[];
  emails?: string[];
  engagementId?: string | null;
}

export const CONTACT_LIMITS = { name: 100, role: 120, phones: 5, emails: 5 } as const;

/** Numbers without a country code are taken to be Indian. */
export const DEFAULT_COUNTRY_CODE = "91";

/**
 * The digits WhatsApp and the phone need, with the country code in front, or null when it is no phone number.
 * "+91 98765 43210", "098765 43210" and "9876543210" all become "919876543210".
 */
export function normalizePhone(raw: string): string | null {
  const text = raw.trim();
  let digits = text.replace(/\D/g, "");
  const international = text.startsWith("+") || digits.startsWith("00");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (!international) {
    if (digits.length === 10) digits = DEFAULT_COUNTRY_CODE + digits;
    else if (digits.length === 11 && digits.startsWith("0")) digits = DEFAULT_COUNTRY_CODE + digits.slice(1);
  }
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

/** "+91 98765 43210" for an Indian mobile, otherwise "+" and the digits. */
export function formatPhone(digits: string): string {
  if (digits.startsWith("91") && digits.length === 12) return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  return `+${digits}`;
}

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

export function normalizeEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  return /^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$/.test(email) ? email : null;
}

/** Every phone number written in some text, normalised, once each. Dates and times are too short to count. */
export function findPhones(text: string): string[] {
  const found = text.replace(EMAIL, " ").match(/(?:\+|\b)\d[\d\s().-]{8,}\d\b/g) ?? [];
  return unique(found.flatMap((raw) => normalizePhone(raw) ?? []));
}

export function findEmails(text: string): string[] {
  return unique((text.match(EMAIL) ?? []).flatMap((raw) => normalizeEmail(raw) ?? []));
}

const unique = <T>(items: T[]) => [...new Set(items)];

const tidy = (text: string | undefined, max: number) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Two ways of writing the same name match: capitals, spacing, full stops and "Mr", "Dr" or "Shri" are ignored. */
export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[.,]/g, " ")
    .split(/\s+/)
    .filter((word) => word && !/^(mr|mrs|ms|dr|shri|smt|sri|prof)$/.test(word))
    .join(" ");
}

/** Trims what was given and keeps only real numbers and addresses. Null when there is no name to file it under. */
export function tidyInput(input: ContactInput): Required<ContactInput> | null {
  const name = tidy(input.name, CONTACT_LIMITS.name);
  if (!name) return null;
  return {
    name,
    role: tidy(input.role, CONTACT_LIMITS.role),
    phones: unique((input.phones ?? []).flatMap((phone) => normalizePhone(phone) ?? [])).slice(0, CONTACT_LIMITS.phones),
    emails: unique((input.emails ?? []).flatMap((email) => normalizeEmail(email) ?? [])).slice(0, CONTACT_LIMITS.emails),
    engagementId: input.engagementId ?? null,
  };
}

/** A person noted on a meeting, as the book takes them. */
export function fromPerson(person: Person, engagementId: string | null = null): ContactInput {
  return {
    name: person.name,
    role: person.role,
    phones: person.phone ? person.phone.split(/[,/;]/) : [],
    emails: person.email ? person.email.split(/[,;\s]+/) : [],
    engagementId,
  };
}

/** A contact as it is written on a meeting: their first number and address. */
export function toPerson(contact: Pick<Contact, "name" | "role" | "phones" | "emails">): Person {
  return {
    name: contact.name,
    ...(contact.role && { role: contact.role }),
    ...(contact.phones[0] && { phone: formatPhone(contact.phones[0]) }),
    ...(contact.emails[0] && { email: contact.emails[0] }),
  };
}

/**
 * Which contact already in the book this is, if any. The same number or email address is the same person.
 * Without either, the same name is, unless that name belongs to someone with other numbers; and on the same
 * meeting, the same name is always the same person, whose details were being corrected.
 */
function matchOf(book: Contact[], input: Required<ContactInput>): Contact | undefined {
  const byDetails = book.find(
    (contact) => contact.phones.some((phone) => input.phones.includes(phone)) || contact.emails.some((email) => input.emails.includes(email))
  );
  if (byDetails) return byDetails;
  const key = nameKey(input.name);
  const named = book.filter((contact) => nameKey(contact.name) === key);
  const hasDetails = input.phones.length > 0 || input.emails.length > 0;
  return (
    (input.engagementId ? named.find((contact) => contact.engagementIds.includes(input.engagementId!)) : undefined) ??
    named.find((contact) => !hasDetails || (contact.phones.length === 0 && contact.emails.length === 0))
  );
}

/**
 * Puts people into the book: someone already in it gains any new number, address, designation and meeting,
 * and anyone else is added. Returns only the contacts that were added or changed, ready to be saved.
 */
export function mergeContacts(book: Contact[], inputs: ContactInput[], now: string = new Date().toISOString()): Contact[] {
  const live = book.filter((contact) => !contact.deletedAt);
  const changed = new Map<string, Contact>();
  for (const raw of inputs) {
    const input = tidyInput(raw);
    if (!input) continue;
    const current = live.map((contact) => changed.get(contact.id) ?? contact);
    const existing = matchOf(current, input);
    if (!existing) {
      const added: Contact = {
        id: crypto.randomUUID(),
        name: input.name,
        role: input.role,
        phones: input.phones,
        emails: input.emails,
        engagementIds: input.engagementId ? [input.engagementId] : [],
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      live.push(added);
      changed.set(added.id, added);
      continue;
    }
    const merged: Contact = {
      ...existing,
      role: input.role || existing.role,
      phones: unique([...existing.phones, ...input.phones]).slice(0, CONTACT_LIMITS.phones),
      emails: unique([...existing.emails, ...input.emails]).slice(0, CONTACT_LIMITS.emails),
      engagementIds: unique([...existing.engagementIds, ...(input.engagementId ? [input.engagementId] : [])]),
    };
    if (JSON.stringify(merged) !== JSON.stringify(existing)) changed.set(existing.id, { ...merged, updatedAt: now });
  }
  return [...changed.values()];
}

/**
 * Contacts that match every word typed, in their name, designation, numbers, addresses or the meetings
 * given for them. A number matches however it is spaced, with or without its country code.
 */
export function searchContacts(contacts: Contact[], query: string, extra: (contact: Contact) => string = () => ""): Contact[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return contacts;
  const digitsTyped = query.replace(/\D/g, "");
  return contacts.filter((contact) => {
    const text = [contact.name, contact.role, ...contact.emails, ...contact.phones.map(formatPhone), extra(contact)].join(" ").toLowerCase();
    // "98765 43210" is one number, typed in two parts.
    if (digitsTyped.length >= 4 && /^[\d\s+()-]+$/.test(query.trim())) return contact.phones.some((phone) => phone.includes(digitsTyped));
    return words.every((word) => text.includes(word) || (/^\+?\d{3,}$/.test(word) && contact.phones.some((phone) => phone.includes(word.replace("+", "")))));
  });
}

/** Opens a WhatsApp chat with the number, with the message typed in, ready to send or change. */
export function whatsappLink(phone: string, message = ""): string | null {
  const digits = normalizePhone(phone);
  if (!digits) return null;
  return `https://wa.me/${digits}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
}

/** "Hello Anil Mehta, regarding Meeting with Anil Mehta on Tue, 15 Dec at 10:30 AM (Secretariat): " */
export function meetingMessage(name: string, entry?: Pick<Engagement, "subject" | "date" | "time" | "venue"> | null): string {
  const hello = `Hello ${name.trim()},`;
  if (!entry) return `${hello} `;
  const when = [
    entry.date && `on ${formatDay(entry.date, { weekday: "short", day: "numeric", month: "short" })}`,
    entry.time && `at ${entry.time}`,
  ]
    .filter(Boolean)
    .join(" ");
  const about = [`regarding ${entry.subject}`, when, entry.venue && `(${entry.venue})`].filter(Boolean).join(" ");
  return `${hello} ${about}: `;
}
