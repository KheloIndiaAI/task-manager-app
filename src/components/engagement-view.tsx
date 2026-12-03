"use client";

import { useEffect, useState } from "react";
import { Carlito } from "next/font/google";
import { FileText, History, Mic, Printer, Trash2 } from "lucide-react";
import { nowMinutes, todayISO } from "@/lib/dates";
import { compareEngagements, isPast } from "@/lib/engagement-logic";
import {
  buildDays,
  buildSheet,
  SHEET,
  SHEET_COLOR,
  subjectRuns,
  UNSCHEDULED_HEADING,
  unscheduledText,
  whenSize,
  type SheetDay,
} from "@/lib/engagement-sheet";
import { ENGAGEMENT_TONE_LABEL, ENGAGEMENT_TONES, type Engagement, type EngagementTone, type NewEngagement } from "@/lib/types";
import { useApp } from "./app-provider";
import { btn, Empty, field, Sheet } from "./ui";

const carlito = Carlito({ weight: "700", subsets: ["latin"], preload: false });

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

const columnLine = `1px solid ${SHEET_COLOR.columnLine}`;
const rowLine = `1px solid ${SHEET_COLOR.rowLine}`;
const venueLine = `1px solid ${SHEET_COLOR.venueLine}`;

function SheetTable({ days, onOpen }: { days: SheetDay[]; onOpen: (entry: Engagement) => void }) {
  return (
    <table className="w-full table-fixed border-collapse">
      <colgroup>
        <col className="w-[88px] sm:w-[21%]" />
        <col />
        <col className="w-[78px] sm:w-[19.5%]" />
      </colgroup>
      <thead>
        <tr style={{ background: SHEET_COLOR.header }}>
          {SHEET.headings.map((heading) => (
            <th
              key={heading}
              scope="col"
              className="h-[1.9em] text-center align-middle text-white"
              style={{ border: columnLine, borderBottom: rowLine }}
            >
              <span className="text-[0.727em]">{heading}</span>
            </th>
          ))}
        </tr>
      </thead>
      {days.map((day) => (
        <tbody key={day.date} className="break-inside-avoid" style={{ background: day.fill }}>
          {day.lines.map(({ date, time, entry, venue }, index) => {
            const edge = `${index === 0 ? "pt-[0.45em]" : ""} ${index === day.lines.length - 1 ? "pb-[0.32em]" : ""}`;
            const borderTop = index === 0 ? rowLine : undefined;
            const borderBottom = index === day.lines.length - 1 ? rowLine : undefined;
            return (
              <tr key={entry?.id ?? "date"} className="align-top">
                <td
                  className={`pl-[0.45em] pr-px ${edge}`}
                  style={{ borderLeft: columnLine, borderRight: columnLine, borderTop, borderBottom }}
                >
                  <span className="block" style={{ fontSize: `${whenSize({ date, time }) / SHEET.entrySize}em` }}>
                    {date && (
                      <span className="whitespace-nowrap" style={{ color: SHEET_COLOR.date }}>
                        {date}
                      </span>
                    )}
                    {date && time && " "}
                    {time && (
                      <span className={date ? "whitespace-nowrap" : "break-words"} style={{ color: SHEET_COLOR.time }}>
                        {time}
                      </span>
                    )}
                  </span>
                </td>
                <td className={`pl-[0.45em] pr-px ${edge}`} style={{ borderTop, borderBottom }}>
                  {entry && (
                    <button
                      type="button"
                      aria-label={`Edit ${entry.subject}`}
                      onClick={() => onOpen(entry)}
                      className="block w-full cursor-pointer break-words text-left hover:underline max-sm:pb-3 print:pb-0"
                    >
                      {subjectRuns(entry).map((run, at) => (
                        <span key={at} style={{ color: run.color }}>
                          {run.text}
                        </span>
                      ))}
                    </button>
                  )}
                </td>
                {venue && (
                  <td
                    rowSpan={venue.span}
                    className={`break-words px-[0.2em] text-center align-middle ${edge}`}
                    style={{
                      color: SHEET_COLOR.venue,
                      borderLeft: venueLine,
                      borderRight: venueLine,
                      borderTop: index === 0 ? venueLine : undefined,
                      borderBottom: index + venue.span === day.lines.length ? venueLine : undefined,
                    }}
                  >
                    <span className="block text-[0.909em] leading-[1.22]">{venue.text}</span>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      ))}
    </table>
  );
}

export function EngagementView() {
  const { engagements, setCaptureOpen } = useApp();
  const { today, minutesNow } = useClock();
  const [editing, setEditing] = useState<Engagement | null>(null);
  const [showPast, setShowPast] = useState(false);

  const sheet = buildSheet(engagements, today, minutesNow);
  const past = engagements.filter((entry) => isPast(entry, today, minutesNow)).sort(compareEngagements);
  const isEmpty = sheet.days.length === 0 && sheet.unscheduled.length === 0;

  return (
    <div className="mx-auto max-w-[735px]">
      <header className="no-print mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Engagement</h1>
        <div className="flex flex-wrap gap-2">
          {!isEmpty && (
            <>
              <a className={`${btn.secondary} max-sm:px-2.5`} href="/api/engagements/export?format=pdf" download>
                <FileText className="h-4 w-4" aria-hidden /> PDF
              </a>
              <a className={`${btn.secondary} max-sm:px-2.5`} href="/api/engagements/export?format=docx" download>
                <FileText className="h-4 w-4" aria-hidden /> Word
              </a>
              <button type="button" className={`${btn.secondary} max-sm:px-2.5`} onClick={() => window.print()}>
                <Printer className="h-4 w-4" aria-hidden /> Print
              </button>
            </>
          )}
          <button type="button" className={`${btn.primary} max-sm:px-2.5`} onClick={() => setCaptureOpen(true)}>
            <Mic className="h-4 w-4" aria-hidden /> Add
          </button>
        </div>
      </header>

      {engagements.length === 0 ? (
        <Empty title="No engagements yet">
          <p>Tap Add to record, upload or type a note — meetings, calls and travel are picked out and added here automatically.</p>
        </Empty>
      ) : (
        <>
          <div
            id="engagement-sheet"
            className={`${carlito.className} bg-white p-1.5 pb-3 text-[11px] leading-[1.22] text-black sm:p-6 sm:text-[11pt]`}
          >
            <p className="py-[0.8em] text-center" style={{ color: SHEET_COLOR.header }}>
              <span className="text-[0.727em]">ENGAGEMENT</span>
            </p>
            {sheet.days.length > 0 && <SheetTable days={sheet.days} onOpen={setEditing} />}
            {isEmpty && <p className="py-6 text-center">Nothing left upcoming. Past entries are below.</p>}
            {sheet.unscheduled.length > 0 && (
              <div className="mt-[1em] px-[0.45em] py-[0.2em]" style={{ background: SHEET_COLOR.shaded }}>
                <p className="text-[0.909em]">{UNSCHEDULED_HEADING}</p>
                <ul className="text-[0.909em]">
                  {sheet.unscheduled.map((entry) => (
                    <li key={entry.id}>
                      <button
                        type="button"
                        aria-label={`Edit ${entry.subject}`}
                        onClick={() => setEditing(entry)}
                        className="block w-full cursor-pointer break-words text-left hover:underline max-sm:py-1.5 print:py-0"
                      >
                        {unscheduledText(entry)}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <p className="no-print mt-2 text-sm text-muted">Select an entry to edit or delete it.</p>
        </>
      )}

      {past.length > 0 && (
        <div className="no-print mt-4">
          <button type="button" className={`${btn.ghost} min-h-9`} onClick={() => setShowPast((value) => !value)}>
            <History className="h-4 w-4" aria-hidden />
            {showPast ? "Hide" : "Show"} {past.length} past {past.length === 1 ? "entry" : "entries"}
          </button>
          {showPast && (
            <div
              className={`${carlito.className} mt-2 bg-white p-1.5 text-[11px] leading-[1.22] opacity-70 sm:p-6 sm:text-[11pt]`}
            >
              <SheetTable days={buildDays(past).reverse()} onOpen={setEditing} />
            </div>
          )}
        </div>
      )}

      {editing && <EditSheet key={editing.id} entry={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
