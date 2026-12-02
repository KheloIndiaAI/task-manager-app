import { addDays, todayISO, weekdayIndex } from "./dates";
import type { Priority, Repeat, Urgency } from "./types";

export interface QuickAddResult {
  title: string;
  dueDate: string | null;
  priority: Priority;
  statedUrgency: Urgency;
  owners: string[];
  repeat: Repeat | null;
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** Reads "Send budget tomorrow !high @Asha every week" into task fields. */
export function parseQuickAdd(input: string, today: string = todayISO()): QuickAddResult {
  const result: QuickAddResult = {
    title: "",
    dueDate: null,
    priority: "medium",
    statedUrgency: "low",
    owners: [],
    repeat: null,
  };
  let text = ` ${input} `;

  const take = (pattern: RegExp, apply: (match: RegExpMatchArray) => void) => {
    const match = text.match(pattern);
    if (!match) return;
    apply(match);
    text = text.replace(match[0], " ");
  };

  take(/\s!(critical|high|medium|low)(?=\s)/i, (m) => (result.priority = m[1].toLowerCase() as Priority));

  for (const match of text.matchAll(/\s@([\p{L}\p{N}_-]{1,40})(?=\s)/gu)) result.owners.push(match[1]);
  text = text.replace(/\s@[\p{L}\p{N}_-]{1,40}(?=\s)/gu, " ");

  take(/\s(?:every (day|week|month)|(daily|weekly|monthly))(?=\s)/i, (m) => {
    const unit = (m[1] ?? m[2]).toLowerCase();
    result.repeat = unit.startsWith("da") ? "daily" : unit.startsWith("week") ? "weekly" : "monthly";
  });

  take(/\s(?:by |on |due )?(today|tomorrow)(?=\s)/i, (m) => {
    result.dueDate = m[1].toLowerCase() === "today" ? today : addDays(today, 1);
  });
  if (!result.dueDate) {
    take(/\sin (\d{1,3}) days?(?=\s)/i, (m) => (result.dueDate = addDays(today, Number(m[1]))));
  }
  if (!result.dueDate) {
    take(new RegExp(`\\s(?:by |on |next |due )(${WEEKDAYS.join("|")})(?=\\s)`, "i"), (m) => {
      const ahead = (WEEKDAYS.indexOf(m[1].toLowerCase()) - weekdayIndex(today) + 7) % 7 || 7;
      result.dueDate = addDays(today, ahead);
    });
  }
  if (result.repeat && !result.dueDate) result.dueDate = today;

  // "Urgent" stays in the title: it may be part of what the task is called.
  if (/\b(urgent|asap|immediately)\b/i.test(text)) result.statedUrgency = "critical";

  result.title = text.replace(/\s+/g, " ").trim();
  return result;
}
