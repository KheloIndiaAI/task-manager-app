import { blankEngagement, duplicateKey } from "./engagement-logic";
import { extractTasks } from "./groq";
import { createEngagements, listEngagements } from "./storage";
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

/**
 * Reads the meetings, calls, events and travel in some text and adds them to the sheet straight away,
 * leaving out any that are already on it. Nothing else is kept: not the text itself, and not any
 * to-dos the AI also finds in it.
 */
export async function addFromText(text: string): Promise<{ added: Engagement[]; skipped: number }> {
  const { footer, rest } = splitFooter(text);
  const drafts = rest ? (await extractTasks(rest)).engagements : [];
  const inputs: NewEngagement[] = [
    ...drafts.map(({ date, endDate, time, subject, venue, tone, sourceQuote, footer: isFooter }) => ({
      ...blankEngagement(isFooter ? capitalised(subject) : subject),
      date,
      endDate,
      time,
      venue,
      tone,
      sourceQuote,
      footer: isFooter,
    })),
    ...footer.map((subject) => ({ ...blankEngagement(subject), footer: true })),
  ];
  if (inputs.length === 0) return { added: [], skipped: 0 };

  const seen = new Set((await listEngagements()).map(duplicateKey));
  const fresh = inputs.filter((input) => {
    const key = duplicateKey(input);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { added: await createEngagements(fresh), skipped: inputs.length - fresh.length };
}
