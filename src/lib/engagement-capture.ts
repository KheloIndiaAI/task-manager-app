import { toPerson, type Contact, type ContactInput } from "./contacts";
import { blankEngagement, duplicateKey } from "./engagement-logic";
import { extractTasks, type PersonDraft } from "./groq";
import { createEngagements, listEngagements, saveContacts } from "./storage";
import type { Engagement, NewEngagement } from "./types";

// "Footer Meeting with …", "Footer: 22 Jan - …" or "- footer – …" at the start of a line.
const FOOTER = /^[\s*•·-]*footer\b[\s:.–—-]*/i;

const capitalised = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * A line that starts with the word "Footer" goes to the footer worded as typed, without a date or time.
 * "Footer" on a line of its own does the same for the lines under it, up to an empty line.
 * Everything else is left to be read for meetings.
 */
export function splitFooter(text: string): { footer: string[]; rest: string } {
  const footer: string[] = [];
  const rest: string[] = [];
  let underHeading = false;
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(FOOTER);
    const words = (match ? line.slice(match[0].length) : line).replace(/\s+/g, " ").trim();
    if (match && !words) underHeading = true;
    else if (!words) {
      underHeading = false;
      rest.push(line);
    } else if (match || underHeading) footer.push(capitalised(words));
    else rest.push(line);
  }
  return { footer, rest: rest.join("\n").trim() };
}

export interface Capture {
  added: Engagement[];
  skipped: number;
  /** People put in the contact book, or with something new about them. */
  contacts: Contact[];
}

const asInput = (person: PersonDraft, engagementId: string | null): ContactInput => ({ ...person, engagementId });

/**
 * Reads the meetings, calls, events and travel in some text and adds them to the sheet straight away,
 * leaving out any that are already on it. The people it gives details of are noted on their meeting and
 * put in the contact book, where the same number or email address is kept as one person. Nothing else is
 * kept: not the text itself, and not any to-dos the AI also finds in it.
 */
export async function addFromText(text: string): Promise<Capture> {
  const { footer, rest } = splitFooter(text);
  const found = rest ? await extractTasks(rest) : null;
  const drafts = found?.engagements ?? [];
  const inputs: { entry: NewEngagement; people: PersonDraft[] }[] = [
    ...drafts.map(({ date, endDate, time, subject, venue, tone, sourceQuote, footer: isFooter, people }) => ({
      entry: {
        ...blankEngagement(isFooter ? capitalised(subject) : subject),
        date,
        endDate,
        time,
        venue,
        tone,
        sourceQuote,
        footer: isFooter,
        contacts: people.map(toPerson),
      },
      people,
    })),
    ...footer.map((subject) => ({ entry: { ...blankEngagement(subject), footer: true }, people: [] })),
  ];

  // A meeting already on the sheet, or listed twice in the text, is added once, and its people go with that one.
  const existing = new Map<string, string | number>((await listEngagements()).map((entry) => [duplicateKey(entry), entry.id]));
  const fresh: typeof inputs = [];
  const later: { index: number; people: PersonDraft[] }[] = [];
  const people: ContactInput[] = (found?.people ?? []).map((person) => asInput(person, null));
  for (const input of inputs) {
    const key = duplicateKey(input.entry);
    const already = existing.get(key);
    if (typeof already === "string") people.push(...input.people.map((person) => asInput(person, already)));
    else if (typeof already === "number") later.push({ index: already, people: input.people });
    else {
      existing.set(key, fresh.length);
      fresh.push(input);
    }
  }
  const added = await createEngagements(fresh.map(({ entry }) => entry));
  fresh.forEach((input, index) => later.push({ index, people: input.people }));
  for (const { index, people: theirs } of later) people.push(...theirs.map((person) => asInput(person, added[index].id)));
  const contacts = people.length > 0 ? await saveContacts(people) : [];
  return { added, skipped: inputs.length - fresh.length, contacts };
}
