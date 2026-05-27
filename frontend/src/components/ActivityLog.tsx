"use client";

import { useEffect, useState } from "react";
import { getActivity, type ActivityEvent } from "@/lib/api";

interface Props {
  boardId?: number;
  refreshKey?: number;
}

const ACTION_META: Record<string, { icon: string; label: (d: ActivityEvent["details"]) => string }> = {
  card_created:  { icon: "✦", label: (d) => `Created "${d.title}" in ${d.column}` },
  card_updated:  { icon: "✎", label: (d) => `Updated "${d.title}"` },
  card_deleted:  { icon: "✕", label: (d) => `Deleted "${d.title}"` },
  card_moved:    { icon: "→", label: (d) => `Moved "${d.title}" from ${d.from} to ${d.to}` },
  sprint_status: { icon: "⚡", label: (d) => `Sprint "${d.sprint}" → ${d.status}` },
};

function formatTime(iso: string): string {
  const d = new Date(iso + "Z"); // SQLite stores UTC without Z
  const now = Date.now();
  const diff = Math.floor((now - d.getTime()) / 1000);
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return d.toLocaleDateString();
}

export const ActivityLog = ({ boardId, refreshKey }: Props) => {
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    getActivity(boardId, 20)
      .then(setEvents)
      .catch(() => setEvents([]))
      .finally(() => setLoading(false));
  }, [boardId, refreshKey]);

  return (
    <div className="rounded-2xl border border-[var(--stroke)] bg-white/80 px-5 py-4 backdrop-blur">
      <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-[var(--gray-text)] mb-3">
        Activity
      </p>

      {loading && (
        <p className="text-center text-xs text-[var(--gray-text)] py-2">Loading…</p>
      )}

      {!loading && events.length === 0 && (
        <p className="text-center text-xs text-[var(--gray-text)] py-2">No activity yet.</p>
      )}

      <ul className="flex flex-col gap-1.5">
        {events.map((ev) => {
          const meta = ACTION_META[ev.action];
          return (
            <li key={ev.id} className="flex items-start gap-2 text-[11px]">
              <span className="flex-shrink-0 w-4 text-center font-bold text-[var(--primary-blue)] mt-0.5 leading-none">
                {meta?.icon ?? "•"}
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-[var(--navy-dark)] leading-snug truncate">
                  {meta ? meta.label(ev.details) : ev.action}
                </p>
                <p className="text-[9px] text-[var(--gray-text)]">
                  {ev.actor} · {formatTime(ev.created_at)}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
