"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { ENGAGEMENT_TONE_LABEL, ENGAGEMENT_TONES, type Engagement, type EngagementTone, type NewEngagement } from "@/lib/types";
import { useApp } from "./app-provider";
import { btn, field, Sheet, sheetFooter } from "./ui";

type Details = Pick<NewEngagement, "date" | "endDate" | "time" | "subject" | "venue" | "tone" | "footer">;

/** A footer line has no date or time of its own, and a last day only counts after the first. */
function tidyDetails(draft: Details): Details {
  const subject = draft.subject.trim();
  if (draft.footer) return { ...draft, subject, date: null, endDate: null, time: null };
  const endDate = draft.date && draft.endDate && draft.endDate > draft.date ? draft.endDate : null;
  return { ...draft, subject, endDate };
}

function Row({ label, className = "", children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {children}
    </label>
  );
}

function EngagementForm({ initial, onSave, onDelete }: { initial: Details; onSave: (value: Details) => void; onDelete: () => void }) {
  const [draft, setDraft] = useState(initial);
  const edit = (change: Partial<Details>) => setDraft((value) => ({ ...value, ...change }));

  return (
    <div className="space-y-4">
      <Row label="Subject">
        <input
          className={field}
          maxLength={500}
          value={draft.subject}
          onChange={(event) => edit({ subject: event.target.value })}
          autoFocus
        />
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
          <span className="block text-muted">The grey box at the bottom of the sheet, worded as written, with no date.</span>
        </span>
      </label>
      <div className={`grid grid-cols-2 gap-3 sm:grid-cols-3 ${draft.footer ? "hidden" : ""}`}>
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
        <Row label="Time">
          <input
            className={field}
            placeholder="05:00 PM"
            maxLength={60}
            value={draft.time ?? ""}
            onChange={(event) => edit({ time: event.target.value || null })}
          />
        </Row>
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
      <div className={`${sheetFooter} flex gap-2`}>
        <button
          type="button"
          className={`${btn.primary} min-h-11 flex-1`}
          disabled={!draft.subject.trim()}
          onClick={() => onSave(tidyDetails(draft))}
        >
          Save
        </button>
        <button type="button" className={`${btn.danger} min-h-11`} onClick={onDelete}>
          <Trash2 className="h-4 w-4" aria-hidden /> Delete
        </button>
      </div>
    </div>
  );
}

export function EngagementDetails({ entry, onClose }: { entry: Engagement; onClose: () => void }) {
  const { saveSheet, deleteEngagement } = useApp();
  const { id, date, endDate, time, subject, venue, tone, footer } = entry;

  return (
    <Sheet title="Engagement" onClose={onClose}>
      <EngagementForm
        initial={{ date, endDate, time, subject, venue, tone, footer }}
        onSave={(patch) => {
          saveSheet({ entries: [{ id, patch }] });
          onClose();
        }}
        onDelete={() => {
          onClose();
          deleteEngagement(entry);
        }}
      />
    </Sheet>
  );
}
