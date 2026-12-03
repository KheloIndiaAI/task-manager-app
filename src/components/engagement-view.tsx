"use client";

import { useEffect, useState } from "react";
import { History, Pencil, Plus, Printer, Trash2 } from "lucide-react";
import { formatDay, nowMinutes, todayISO } from "@/lib/dates";
import { blankEngagement, compareEngagements, isPast } from "@/lib/engagement-logic";
import { ENGAGEMENT_TONE_LABEL, ENGAGEMENT_TONES, type Engagement, type EngagementTone, type NewEngagement } from "@/lib/types";
import { useApp } from "./app-provider";
import { btn, card, Empty, field, Sheet } from "./ui";

const TONE_TEXT: Record<EngagementTone, string> = {
  normal: "text-ink",
  flag: "font-semibold text-danger",
  travel: "font-semibold text-info",
};

const TONE_ROW: Record<EngagementTone, string> = {
  normal: "",
  flag: "bg-danger-soft/40",
  travel: "bg-info-soft/40",
};

/** Re-renders once a minute, in the app's time zone, so past entries drop off on their own. */
function useClock() {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((value) => value + 1), 60_000);
    return () => clearInterval(timer);
  }, []);
  void tick;
  return { today: todayISO(), minutesNow: nowMinutes() };
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {children}
    </label>
  );
}

function EngagementForm({
  initial,
  busy,
  onSave,
  onCancel,
}: {
  initial: NewEngagement;
  busy: boolean;
  onSave: (value: NewEngagement) => void;
  onCancel?: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const edit = (change: Partial<NewEngagement>) => setDraft((value) => ({ ...value, ...change }));

  return (
    <div className="space-y-4">
      <Row label="Subject">
        <input
          className={field}
          maxLength={200}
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
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={`${btn.primary} min-h-11`}
          disabled={busy || !draft.subject.trim()}
          onClick={() => onSave({ ...draft, subject: draft.subject.trim() })}
        >
          Save
        </button>
        {onCancel && (
          <button type="button" className={`${btn.ghost} min-h-11`} disabled={busy} onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}

function AddSheet({ onClose }: { onClose: () => void }) {
  const { addEngagement } = useApp();
  const [busy, setBusy] = useState(false);

  return (
    <Sheet title="Add engagement" onClose={onClose}>
      <EngagementForm
        initial={blankEngagement("")}
        busy={busy}
        onCancel={onClose}
        onSave={async (value) => {
          setBusy(true);
          if (await addEngagement(value)) onClose();
          setBusy(false);
        }}
      />
    </Sheet>
  );
}

function EditSheet({ entry, onClose }: { entry: Engagement; onClose: () => void }) {
  const { patchEngagement, deleteEngagement } = useApp();
  const [busy, setBusy] = useState(false);

  return (
    <Sheet title="Engagement" onClose={onClose}>
      <EngagementForm
        initial={entry}
        busy={busy}
        onSave={async (value) => {
          setBusy(true);
          await patchEngagement(entry.id, value);
          setBusy(false);
          onClose();
        }}
      />
      <div className="mt-4 border-t border-line pt-3">
        <button
          type="button"
          className={btn.danger}
          onClick={() => {
            onClose();
            void deleteEngagement(entry);
          }}
        >
          <Trash2 className="h-4 w-4" aria-hidden /> Delete
        </button>
      </div>
    </Sheet>
  );
}

function EntryRow({ entry, onOpen }: { entry: Engagement; onOpen: () => void }) {
  return (
    <tr className={`border-b border-line align-top last:border-0 ${TONE_ROW[entry.tone]}`}>
      <td className="whitespace-nowrap py-2.5 pr-3 text-sm font-medium">
        {entry.date ? formatDay(entry.date, { weekday: "short", day: "numeric", month: "short" }) : "—"}
        {entry.time && (
          <>
            <br />
            <span className="font-normal text-muted">{entry.time}</span>
          </>
        )}
      </td>
      <td className={`py-2.5 pr-3 text-sm ${TONE_TEXT[entry.tone]}`}>{entry.subject}</td>
      <td className="py-2.5 pr-3 text-sm text-muted">{entry.venue || "—"}</td>
      <td className="no-print py-2.5 text-right">
        <button type="button" className={btn.icon} aria-label={`Edit ${entry.subject}`} onClick={onOpen}>
          <Pencil className="h-4 w-4" aria-hidden />
        </button>
      </td>
    </tr>
  );
}

export function EngagementView() {
  const { engagements } = useApp();
  const { today, minutesNow } = useClock();
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<Engagement | null>(null);
  const [showPast, setShowPast] = useState(false);

  const scheduled = engagements.filter((entry) => entry.date).sort(compareEngagements);
  const unscheduled = engagements.filter((entry) => !entry.date).sort(compareEngagements);
  const upcoming = scheduled.filter((entry) => !isPast(entry, today, minutesNow));
  const past = scheduled.filter((entry) => isPast(entry, today, minutesNow)).reverse();

  return (
    <div className="mx-auto max-w-4xl">
      <header className="no-print mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Engagement</h1>
        <div className="flex gap-2">
          <button type="button" className={btn.secondary} disabled={engagements.length === 0} onClick={() => window.print()}>
            <Printer className="h-4 w-4" aria-hidden /> Print
          </button>
          <button type="button" className={btn.primary} onClick={() => setShowAdd(true)}>
            <Plus className="h-4 w-4" aria-hidden /> Add
          </button>
        </div>
      </header>

      {engagements.length === 0 ? (
        <Empty title="No engagements yet">
          <p>Add one above, or paste a note or schedule as text — meetings, calls and travel are picked out and added here automatically.</p>
        </Empty>
      ) : (
        <div id="engagement-sheet" className={card}>
          <h2 className="text-center text-xs font-semibold uppercase tracking-widest text-muted">Engagement</h2>
          {upcoming.length === 0 ? (
            <p className="mt-4 py-6 text-center text-sm text-muted">Nothing left upcoming. Past entries are below.</p>
          ) : (
            <table className="mt-3 w-full border-collapse">
              <thead>
                <tr className="border-b-2 border-line-strong text-left text-xs font-semibold uppercase tracking-wide text-muted">
                  <th className="w-32 py-2 pr-3 sm:w-40">Date / Time</th>
                  <th className="py-2 pr-3">Subject</th>
                  <th className="py-2 pr-3">Venue</th>
                  <th className="no-print w-11 py-2" />
                </tr>
              </thead>
              <tbody>
                {upcoming.map((entry) => (
                  <EntryRow key={entry.id} entry={entry} onOpen={() => setEditing(entry)} />
                ))}
              </tbody>
            </table>
          )}

          {unscheduled.length > 0 && (
            <div className="no-print mt-4 rounded-xl bg-raised p-3">
              <p className="text-sm font-semibold">To be scheduled</p>
              <ul className="mt-1.5 space-y-1">
                {unscheduled.map((entry) => (
                  <li key={entry.id}>
                    <button
                      type="button"
                      onClick={() => setEditing(entry)}
                      className="flex min-h-9 w-full items-center justify-between gap-3 rounded-lg px-1 text-left text-sm hover:bg-surface"
                    >
                      <span className="min-w-0 break-words">
                        {entry.subject}
                        {entry.venue ? ` — ${entry.venue}` : ""}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {past.length > 0 && (
            <div className="no-print mt-4 border-t border-line pt-3">
              <button
                type="button"
                className={`${btn.ghost} min-h-9`}
                onClick={() => setShowPast((value) => !value)}
              >
                <History className="h-4 w-4" aria-hidden />
                {showPast ? "Hide" : "Show"} {past.length} past {past.length === 1 ? "entry" : "entries"}
              </button>
              {showPast && (
                <table className="mt-2 w-full border-collapse opacity-70">
                  <tbody>
                    {past.map((entry) => (
                      <EntryRow key={entry.id} entry={entry} onOpen={() => setEditing(entry)} />
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      )}

      {showAdd && <AddSheet onClose={() => setShowAdd(false)} />}
      {editing && <EditSheet key={editing.id} entry={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
