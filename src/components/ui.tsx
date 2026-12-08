"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { formatDueDate, type DueTone } from "@/lib/format";
import { LEVEL_LABEL, type Level } from "@/lib/types";

const base =
  "inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-60 min-h-10 px-3.5";
export const btn = {
  primary: `${base} bg-accent text-on-accent hover:bg-accent-hover`,
  secondary: `${base} border border-line bg-surface text-ink hover:bg-raised`,
  ghost: `${base} text-muted hover:bg-raised hover:text-ink`,
  danger: `${base} text-danger hover:bg-danger-soft`,
  icon: "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-raised hover:text-ink",
};

export const field =
  "w-full min-h-10 rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink";
export const compactField = "min-h-9 max-w-full rounded-lg border border-line-strong bg-surface px-2 text-sm text-ink";
export const card = "rounded-2xl border border-line bg-surface p-4 sm:p-5";

const LEVEL_STYLE: Record<Level, string> = {
  critical: "bg-danger-soft text-danger",
  high: "bg-warn-soft text-warn",
  medium: "bg-info-soft text-info",
  low: "bg-raised text-muted",
};

const chip = "inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium";

export function LevelChip({ level, label }: { level: Level; label?: string }) {
  return (
    <span className={`${chip} ${LEVEL_STYLE[level]}`}>
      {LEVEL_LABEL[level]}
      {label && <span>{label}</span>}
    </span>
  );
}

const DUE_STYLE: Record<DueTone, string> = {
  overdue: "bg-danger-soft text-danger",
  today: "bg-warn-soft text-warn",
  soon: "bg-raised text-ink",
  later: "bg-raised text-muted",
  none: "text-muted",
};

export function DueChip({ dueDate, today }: { dueDate: string | null; today: string }) {
  const due = formatDueDate(dueDate, today);
  return <span className={`${chip} ${DUE_STYLE[due.tone]}`}>{due.label}</span>;
}

const OWNER_HUES = [250, 200, 160, 130, 35, 10, 320];

export function OwnerChip({ name }: { name: string }) {
  const hue = OWNER_HUES[[...name.toLowerCase()].reduce((sum, c) => sum + c.charCodeAt(0), 0) % OWNER_HUES.length];
  return (
    <span className={`${chip} border border-line text-ink`}>
      <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: `hsl(${hue} 65% 50%)` }} />
      {name}
    </span>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line-strong px-4 py-8 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="mt-1 text-sm text-muted">{children}</div>}
    </div>
  );
}

/** A side panel on wide screens and a bottom sheet on phones. */
export function Sheet({
  title,
  onClose,
  canClose = () => true,
  children,
}: {
  title: string;
  onClose: () => void;
  canClose?: () => boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    // Opening a dialog focuses its first button, so a field to be typed in straight away asks for it here.
    dialog?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    return () => dialog?.close();
  }, []);

  const tryClose = () => {
    if (canClose()) onClose();
  };

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={title}
      onCancel={(event) => {
        if (event.target !== ref.current) return;
        event.preventDefault();
        tryClose();
      }}
      onMouseDown={(event) => {
        if (event.target === ref.current) tryClose();
      }}
    >
      <div className="min-h-full px-4 pb-6 pt-3 sm:px-6">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" className={btn.icon} onClick={tryClose} aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
