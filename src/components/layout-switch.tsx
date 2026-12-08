"use client";

import { List, Table } from "lucide-react";
import { setLayout, useLayout } from "./use-tab";

const OPTIONS = [
  { id: "list", label: "List", icon: List },
  { id: "sheet", label: "Sheet", icon: Table },
] as const;

/** Phones only: a list that is easy to read, or the sheet as it prints. */
export function LayoutSwitch({ onChange }: { onChange?: () => void }) {
  const layout = useLayout();
  return (
    <div role="group" aria-label="Show as" className="inline-flex w-fit gap-1 rounded-xl border border-line bg-raised p-1 sm:hidden">
      {OPTIONS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          aria-pressed={layout === id}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3.5 text-sm font-medium text-muted transition-colors aria-pressed:bg-surface aria-pressed:text-accent-ink aria-pressed:shadow-sm"
          onClick={() => {
            onChange?.();
            setLayout(id);
          }}
        >
          <Icon className="h-4 w-4" aria-hidden /> {label}
        </button>
      ))}
    </div>
  );
}
