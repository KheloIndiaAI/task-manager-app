"use client";

import { useEffect, useState } from "react";
import { History, Mic, Pencil, Printer, Trash2 } from "lucide-react";
import { formatDay, nowMinutes, todayISO } from "@/lib/dates";
import { compareEngagements, isPast } from "@/lib/engagement-logic";
import { ENGAGEMENT_TONE_LABEL, ENGAGEMENT_TONES, type Engagement, type EngagementTone, type NewEngagement } from "@/lib/types";
import { useApp } from "./app-provider";
import { btn, Empty, field, Sheet } from "./ui";

// This sheet is meant to read as a printed schedule document, so its colors are
// fixed rather than tied to the app's own light/dark theme tokens.
const SUBJECT_COLOR: Record<EngagementTone, string> = {
  normal: "text-[#1a56db]",
  flag: "font-semibold text-[#c0202a]",
  travel: "font-semibold text-[#c0202a]",
};
const TRAVEL_ROW_BG = "#fdf0dc";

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

function formatSheetDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y} (${formatDay(iso, { weekday: "short" })})`;
}

function groupByDate(list: Engagement[]): { date: string; entries: Engagement[] }[] {
  const groups: { date: string; entries: Engagement[] }[] = [];
  for (const entry of list) {
    if (!entry.date) continue;
    const last = groups[groups.length - 1];
    if (last && last.date === entry.date) last.entries.push(entry);
    else groups.push({ date: entry.date, entries: [entry] });
  }
  return groups;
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

function SheetTable({ entries, onOpen }: { entries: Engagement[]; onOpen: (entry: Engagement) => void }) {
  const groups = groupByDate(entries);
  return (
    <table className="w-full border-collapse text-sm">
      <thead>
        <tr className="bg-[#1e3a6e] text-left text-xs font-semibold uppercase tracking-wide text-white">
          <th className="w-[30%] py-2 px-3 sm:w-[18%]">Date / Time</th>
          <th className="py-2 px-3">Subject</th>
          <th className="w-[26%] py-2 px-3">Venue</th>
          <th className="no-print w-10 py-2" />
        </tr>
      </thead>
      <tbody>
        {groups.map((group) =>
          group.entries.map((entry, i) => {
            const travel = group.entries.some((item) => item.tone === "travel");
            const last = i === group.entries.length - 1;
            return (
              <tr
                key={entry.id}
                style={{ background: travel ? TRAVEL_ROW_BG : "#ffffff" }}
                className={`align-top ${last ? "border-b border-[#d8d8d8]" : ""}`}
              >
                <td className="px-3 py-2 align-top">
                  {i === 0 && <div className="font-bold text-[#1e3a6e]">{formatSheetDate(group.date)}</div>}
                  <div className="font-medium text-[#7a1f1f]">{entry.time ?? "—"}</div>
                </td>
                <td className={`px-3 py-2 ${SUBJECT_COLOR[entry.tone]}`}>{entry.subject}</td>
                <td className="px-3 py-2 text-[#1a1a1a]">{entry.venue || "—"}</td>
                <td className="no-print px-1 py-2 text-right">
                  <button type="button" className={btn.icon} aria-label={`Edit ${entry.subject}`} onClick={() => onOpen(entry)}>
                    <Pencil className="h-4 w-4" aria-hidden />
                  </button>
                </td>
              </tr>
            );
          }),
        )}
      </tbody>
    </table>
  );
}

export function EngagementView() {
  const { engagements, setCaptureOpen } = useApp();
  const { today, minutesNow } = useClock();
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
          <button type="button" className={btn.primary} onClick={() => setCaptureOpen(true)}>
            <Mic className="h-4 w-4" aria-hidden /> Add
          </button>
        </div>
      </header>

      {engagements.length === 0 ? (
        <Empty title="No engagements yet">
          <p>Tap Add to record, upload or type a note — meetings, calls and travel are picked out and added here automatically.</p>
        </Empty>
      ) : (
        <div id="engagement-sheet" className="overflow-hidden rounded-lg border border-[#c7c7c7] bg-white text-[#1a1a1a]">
          <div className="border-b border-[#c7c7c7] py-3 text-center">
            <span className="text-sm font-bold uppercase tracking-[0.2em] text-[#1e3a6e]">Engagement</span>
          </div>
          {upcoming.length === 0 ? (
            <p className="py-6 text-center text-sm text-[#5a5a5a]">Nothing left upcoming. Past entries are below.</p>
          ) : (
            <SheetTable entries={upcoming} onOpen={setEditing} />
          )}

          {unscheduled.length > 0 && (
            <div className="no-print border-t border-[#c7c7c7] bg-[#f1f1f1] p-3">
              <p className="text-sm font-bold text-[#1a1a1a]">Meetings / Engagements to be Scheduled</p>
              <ul className="mt-1.5 space-y-1">
                {unscheduled.map((entry) => (
                  <li key={entry.id}>
                    <button
                      type="button"
                      onClick={() => setEditing(entry)}
                      className="flex min-h-9 w-full items-center justify-between gap-3 rounded-lg px-1 text-left text-sm text-[#1a1a1a] hover:bg-white"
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
            <div className="no-print border-t border-[#c7c7c7] p-3">
              <button type="button" className={`${btn.ghost} min-h-9`} onClick={() => setShowPast((value) => !value)}>
                <History className="h-4 w-4" aria-hidden />
                {showPast ? "Hide" : "Show"} {past.length} past {past.length === 1 ? "entry" : "entries"}
              </button>
              {showPast && (
                <div className="mt-2 opacity-70">
                  <SheetTable entries={past} onOpen={setEditing} />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {editing && <EditSheet key={editing.id} entry={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
