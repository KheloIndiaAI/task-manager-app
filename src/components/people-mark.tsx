import { Users } from "lucide-react";

/** Shown after a meeting that has people noted on it. On screen only. */
export function PeopleMark({ count, entryId }: { count: number; entryId?: string }) {
  return (
    <span
      className="no-print ml-1.5 inline-flex items-center gap-0.5 rounded-full bg-accent px-1.5 py-px align-middle text-[11px] font-semibold leading-4 text-on-accent"
      title={`${count} ${count === 1 ? "person" : "people"} noted`}
      data-people={entryId}
    >
      <Users className="h-3 w-3" aria-hidden />
      {count}
    </span>
  );
}
