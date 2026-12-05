import { blankEngagement } from "./engagement-logic";
import { extractTasks } from "./groq";
import { createEngagements } from "./storage";
import type { Engagement } from "./types";

/**
 * Reads the meetings, calls, events and travel in some text and adds them to the sheet straight away.
 * Nothing else is kept: not the text itself, and not any to-dos the AI also finds in it.
 */
export async function addFromText(text: string): Promise<Engagement[]> {
  const { engagements } = await extractTasks(text);
  if (engagements.length === 0) return [];
  return createEngagements(
    engagements.map(({ date, time, subject, venue, tone, sourceQuote }) => ({
      ...blankEngagement(subject),
      date,
      time,
      venue,
      tone,
      sourceQuote,
    }))
  );
}
