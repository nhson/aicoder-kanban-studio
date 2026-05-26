"use client";

import { useState } from "react";
import type { BoardData } from "@/lib/kanban";

interface Props {
  board: BoardData;
}

function isOverdue(due: string | null): boolean {
  if (!due) return false;
  return new Date(due) < new Date(new Date().toDateString());
}

export const BoardStats = ({ board }: Props) => {
  const [collapsed, setCollapsed] = useState(false);

  const allCards = Object.values(board.cards);
  const totalCards = allCards.length;
  const totalPoints = allCards.reduce((s, c) => s + (c.story_points ?? 0), 0);
  const overdueCount = allCards.filter((c) => isOverdue(c.due_date)).length;
  const byPriority: Record<string, number> = { urgent: 0, high: 0, medium: 0, low: 0 };
  allCards.forEach((c) => { if (c.priority in byPriority) byPriority[c.priority]++; });

  const lastCol = board.columns[board.columns.length - 1];
  const doneCount = lastCol ? lastCol.cardIds.length : 0;
  const completionPct = totalCards > 0 ? Math.round((doneCount / totalCards) * 100) : 0;

  if (collapsed) {
    return (
      <button
        onClick={() => setCollapsed(false)}
        className="flex items-center gap-2 rounded-2xl border border-[var(--stroke)] bg-white/80 px-4 py-2.5 text-xs font-semibold text-[var(--gray-text)] backdrop-blur hover:text-[var(--navy-dark)]"
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
          <path d="M2 4h10M2 7h7M2 10h5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
        Stats
        <span className="ml-1 rounded-full bg-[var(--surface)] px-2 py-0.5">{totalCards} cards · {completionPct}%</span>
      </button>
    );
  }

  return (
    <div className="rounded-2xl border border-[var(--stroke)] bg-white/80 px-5 py-4 backdrop-blur">
      <div className="flex items-center justify-between mb-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-[var(--gray-text)]">Board Stats</p>
        <button
          onClick={() => setCollapsed(true)}
          className="text-[var(--gray-text)] hover:text-[var(--navy-dark)]"
          aria-label="Collapse stats"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
            <path d="M11 9L7 5l-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl bg-[var(--surface)] px-3 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--gray-text)]">Total</p>
          <p className="mt-1 font-display text-2xl font-bold text-[var(--navy-dark)]">{totalCards}</p>
          <p className="text-[10px] text-[var(--gray-text)]">cards</p>
        </div>
        <div className="rounded-xl bg-[var(--surface)] px-3 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--gray-text)]">Story Pts</p>
          <p className="mt-1 font-display text-2xl font-bold text-[var(--primary-blue)]">{totalPoints}</p>
          <p className="text-[10px] text-[var(--gray-text)]">estimated</p>
        </div>
        <div className="rounded-xl bg-[var(--surface)] px-3 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--gray-text)]">Done</p>
          <p className="mt-1 font-display text-2xl font-bold text-emerald-500">{completionPct}%</p>
          <p className="text-[10px] text-[var(--gray-text)]">{doneCount}/{totalCards}</p>
        </div>
        <div className="rounded-xl bg-[var(--surface)] px-3 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--gray-text)]">Overdue</p>
          <p className={`mt-1 font-display text-2xl font-bold ${overdueCount > 0 ? "text-red-500" : "text-[var(--gray-text)]"}`}>{overdueCount}</p>
          <p className="text-[10px] text-[var(--gray-text)]">cards</p>
        </div>
      </div>

      {/* Completion progress bar */}
      <div className="mt-3">
        <div className="h-1.5 w-full rounded-full bg-[var(--surface)]">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all duration-500"
            style={{ width: `${completionPct}%` }}
          />
        </div>
      </div>

      {/* Priority breakdown */}
      {totalCards > 0 && (
        <div className="mt-3 flex items-center gap-3">
          {Object.entries({ urgent: "#ef4444", high: "#f97316", medium: "#eab308", low: "#22c55e" })
            .filter(([k]) => byPriority[k] > 0)
            .map(([k, color]) => (
              <div key={k} className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
                <span className="text-[10px] font-semibold capitalize text-[var(--gray-text)]">
                  {k} {byPriority[k]}
                </span>
              </div>
            ))}
        </div>
      )}
    </div>
  );
};
