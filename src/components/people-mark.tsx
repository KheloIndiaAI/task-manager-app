import { Users, Video } from "lucide-react";

/** Shown after a meeting that has people noted on it. On screen only. */
export function PeopleMark({ count, link = false, entryId }: { count: number; link?: boolean; entryId?: string }) {
  return (
    <span
      className="no-print ml-1.5 inline-flex items-center gap-1 rounded-full bg-accent px-1.5 py-px align-middle text-[11px] font-semibold leading-4 text-on-accent"
      title={[link && "Has a meeting link", count > 0 && `${count} ${count === 1 ? "person" : "people"} noted`].filter(Boolean).join(", ")}
      data-people={entryId}
    >
      {link && <Video className="h-3 w-3" aria-hidden />}
      {count > 0 && (
        <span className="inline-flex items-center gap-0.5">
          <Users className="h-3 w-3" aria-hidden />
          {count}
        </span>
      )}
    </span>
  );
}
