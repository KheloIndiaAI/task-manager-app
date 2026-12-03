"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { ENGAGEMENT_TONE_LABEL, ENGAGEMENT_TONES, type Engagement, type EngagementTone, type NewEngagement } from "@/lib/types";
import { useApp } from "./app-provider";
import { btn, field, Sheet } from "./ui";

type Details = Pick<NewEngagement, "date" | "time" | "subject" | "venue" | "tone">;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {children}
    </label>
  );
}

function EngagementForm({ initial, onSave }: { initial: Details; onSave: (value: Details) => void }) {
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
      <div className="grid grid-cols-2 gap-3">
        <Row label="Date">
          <input
            type="date"
            className={field}
            value={draft.date ?? ""}
            onChange={(event) => edit({ date: event.target.value || null })}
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
      <Row label="Venue">
        <input className={field} maxLength={200} value={draft.venue} onChange={(event) => edit({ venue: event.target.value })} />
      </Row>
      <Row label="Type">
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
      <button
        type="button"
        className={`${btn.primary} min-h-11`}
        disabled={!draft.subject.trim()}
        onClick={() => onSave({ ...draft, subject: draft.subject.trim() })}
      >
        Save
      </button>
    </div>
  );
}

export function EngagementDetails({ entry, onClose }: { entry: Engagement; onClose: () => void }) {
  const { saveSheet, deleteEngagement } = useApp();
  const { id, date, time, subject, venue, tone } = entry;

  return (
    <Sheet title="Engagement" onClose={onClose}>
      <EngagementForm
        initial={{ date, time, subject, venue, tone }}
        onSave={(patch) => {
          saveSheet({ entries: [{ id, patch }] });
          onClose();
        }}
      />
      <div className="mt-4 border-t border-line pt-3">
        <button
          type="button"
          className={btn.danger}
          onClick={() => {
            onClose();
            deleteEngagement(entry);
          }}
        >
          <Trash2 className="h-4 w-4" aria-hidden /> Delete
        </button>
      </div>
    </Sheet>
  );
}
