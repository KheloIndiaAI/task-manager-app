import { addDays, todayISO } from "./dates";
import { blankEngagement } from "./engagement-logic";
import type { Engagement } from "./types";

/** Meetings held every week, which put themselves on the sheet. `first` sets the day of the week. */
export const STANDING_MEETINGS = [
  { key: "league-committee", subject: "League Committee", venue: "VC", time: "07:00 PM", first: "2026-12-16", last: "2027-01-31" },
];

/**
 * The weekly meetings from today on that are not yet on record. Each date has its own fixed ID, so one that
 * has since been edited, ticked off or deleted is still on record, and is never added again.
 */
export function missingStandingMeetings(onRecord: ReadonlySet<string>, today: string = todayISO(), now: Date = new Date()): Engagement[] {
  const added = now.toISOString();
  return STANDING_MEETINGS.flatMap(({ key, subject, venue, time, first, last }) => {
    const meetings: Engagement[] = [];
    for (let date = first; date <= last; date = addDays(date, 7)) {
      const id = `${key}-${date}`;
      if (date < today || onRecord.has(id)) continue;
      meetings.push({ ...blankEngagement(subject), venue, time, date, id, createdAt: added, updatedAt: added });
    }
    return meetings;
  });
}
