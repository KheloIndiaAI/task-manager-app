"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { addDays, todayISO } from "@/lib/dates";
import { parseTimeStart, tidyTime } from "@/lib/engagement-logic";
import { ENGAGEMENT_TONE_LABEL, ENGAGEMENT_TONES, type Engagement, type EngagementTone, type NewEngagement } from "@/lib/types";
import { useApp } from "./app-provider";
import { btn, field, Sheet, sheetFooter } from "./ui";

type Details = Pick<NewEngagement, "date" | "endDate" | "time" | "subject" | "venue" | "tone" | "footer">;

const BLANK: Details = { date: null, endDate: null, time: null, subject: "", venue: "", tone: "normal", footer: false };

/** A footer line has no date or time of its own, and a last day only counts after the first. */
function tidyDetails(draft: Details): Details {
  const subject = draft.subject.trim();
  const venue = draft.venue.trim();
  const time = draft.time ? tidyTime(draft.time) || null : null;
  if (draft.footer) return { ...draft, subject, venue, date: null, endDate: null, time: null };
  const endDate = draft.date && draft.endDate && draft.endDate > draft.date ? draft.endDate : null;
  return { ...draft, subject, venue, time, endDate };
}

const same = (a: Details, b: Details) => JSON.stringify(tidyDetails(a)) === JSON.stringify(tidyDetails(b));

function Row({ label, className = "", children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {children}
    </label>
  );
}

const chip =
  "inline-flex min-h-8 items-center rounded-md border border-line px-2.5 text-xs font-medium text-muted transition-colors hover:bg-raised hover:text-ink aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent-ink pointer-coarse:min-h-10";

/**
 * The details of one meeting or footer line, to add a new one or change one that is there.
 * Closing it with something changed asks first, so that a slip of the finger doesn't lose what was typed.
 */
export function EngagementDetails({ entry, onClose }: { entry?: Engagement; onClose: () => void }) {
  const { saveSheet, deleteEngagement, addEngagement, notify } = useApp();
  const initial: Details = entry
    ? { date: entry.date, endDate: entry.endDate, time: entry.time, subject: entry.subject, venue: entry.venue, tone: entry.tone, footer: entry.footer }
    : BLANK;
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const edit = (change: Partial<Details>) => setDraft((value) => ({ ...value, ...change }));
  const changed = !same(draft, initial);
  const today = todayISO();
  const tomorrow = addDays(today, 1);
  const unreadTime = Boolean(draft.time?.trim()) && parseTimeStart(draft.time) === null;
  const what = draft.footer ? "footer line" : "meeting";

  const save = async () => {
    const value = tidyDetails(draft);
    if (!value.subject || saving) return;
    if (!entry) {
      setSaving(true);
      const added = await addEngagement(value);
      setSaving(false);
      if (!added) return;
      notify(`Added “${added.subject}”`);
    } else if (changed) {
      saveSheet({ entries: [{ id: entry.id, patch: value }] });
      notify("Changes saved");
    }
    onClose();
  };

  return (
    <Sheet
      title={entry ? (entry.footer ? "Footer line" : "Meeting details") : "New meeting"}
      onClose={onClose}
      canClose={() => !changed || window.confirm(`Discard the changes to this ${what}?`)}
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Row label={draft.footer ? "Text" : "Subject"}>
          <input
            className={field}
            maxLength={500}
            value={draft.subject}
            placeholder={draft.footer ? "e.g. 22 Jan - Conclave" : "e.g. Meeting with ED Finance"}
            onChange={(event) => edit({ subject: event.target.value })}
            data-autofocus
            enterKeyHint="done"
          />
        </Row>
        <div className={`space-y-3 ${draft.footer ? "hidden" : ""}`}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Row label="Date">
              <input
                type="date"
                className={field}
                value={draft.date ?? ""}
                onChange={(event) => edit({ date: event.target.value || null })}
              />
            </Row>
            <Row label="Until (optional)">
              <input
                type="date"
                className={field}
                min={draft.date ?? undefined}
                disabled={!draft.date}
                value={draft.endDate ?? ""}
                onChange={(event) => edit({ endDate: event.target.value || null })}
              />
            </Row>
            <Row label="Time" className="max-sm:col-span-2">
              <input
                className={field}
                placeholder="05:00 PM"
                maxLength={60}
                aria-invalid={unreadTime || undefined}
                aria-describedby={unreadTime ? "time-hint" : undefined}
                value={draft.time ?? ""}
                onChange={(event) => edit({ time: event.target.value || null })}
                // "5 pm" is shown as the sheet will print it, 05:00 PM.
                onBlur={(event) => event.target.value && edit({ time: tidyTime(event.target.value) || null })}
              />
            </Row>
          </div>
          <div className="-mt-1 flex flex-wrap gap-1.5" role="group" aria-label="Quick dates">
            <button type="button" className={chip} aria-pressed={draft.date === today && !draft.endDate} onClick={() => edit({ date: today, endDate: null })}>
              Today
            </button>
            <button type="button" className={chip} aria-pressed={draft.date === tomorrow && !draft.endDate} onClick={() => edit({ date: tomorrow, endDate: null })}>
              Tomorrow
            </button>
            {draft.date && (
              <button type="button" className={chip} onClick={() => edit({ date: null, endDate: null })}>
                No date yet
              </button>
            )}
          </div>
          {unreadTime && (
            <p id="time-hint" className="text-sm text-warn">
              This can&apos;t be read as a time, so it is shown after the timed meetings of the day and won&apos;t drop off the sheet on its
              own. Write it like 05:00 PM or 10:00 AM - 12:00 PM.
            </p>
          )}
        </div>
        <Row label="Venue" className={draft.footer ? "hidden" : ""}>
          <input className={field} maxLength={200} value={draft.venue} onChange={(event) => edit({ venue: event.target.value })} />
        </Row>
        <Row label="Type" className={draft.footer ? "hidden" : ""}>
          <select
            className={field}
            value={draft.tone}
            onChange={(event) => edit({ tone: event.target.value as EngagementTone })}
          >
            {ENGAGEMENT_TONES.map((tone) => (
              <option key={tone} value={tone}>
                {ENGAGEMENT_TONE_LABEL[tone]}
              </option>
            ))}
          </select>
        </Row>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="h-4.5 w-4.5 accent-[var(--c-accent)]"
            checked={draft.footer}
            onChange={(event) => edit({ footer: event.target.checked })}
          />
          <span>
            <span className="font-medium">Show in the footer</span>
            <span className="block text-muted">The box at the bottom of the sheet, worded as written, with no date.</span>
          </span>
        </label>
        <div className={`${sheetFooter} flex gap-2`}>
          <button type="submit" className={`${btn.primary} min-h-11 flex-1`} disabled={!draft.subject.trim() || saving}>
            {entry ? "Save" : `Add ${what}`}
          </button>
          {entry && (
            <button
              type="button"
              className={`${btn.danger} min-h-11`}
              onClick={() => {
                onClose();
                deleteEngagement(entry);
              }}
            >
              <Trash2 className="h-4 w-4" aria-hidden /> Delete
            </button>
          )}
        </div>
      </form>
    </Sheet>
  );
}
