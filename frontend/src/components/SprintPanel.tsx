"use client";

import { useState } from "react";
import clsx from "clsx";
import type { Sprint } from "@/lib/kanban";
import { BurndownChart } from "@/components/BurndownChart";
import { VelocityChart } from "@/components/VelocityChart";

const STATUS_CONFIG = {
  planned: { label: "Planned", cls: "bg-gray-100 text-gray-500" },
  active:  { label: "Active",  cls: "bg-blue-100 text-blue-600" },
  completed: { label: "Done",  cls: "bg-emerald-100 text-emerald-600" },
} as const;

interface Props {
  sprints: Sprint[];
  boardId?: number;
  onCreateSprint: (name: string, goal: string, startDate: string | null, endDate: string | null) => Promise<void>;
  onUpdateSprint: (id: number, updates: Partial<Sprint>) => Promise<void>;
  onDeleteSprint: (id: number) => Promise<void>;
}

export const SprintPanel = ({ sprints, boardId, onCreateSprint, onUpdateSprint, onDeleteSprint }: Props) => {
  const [collapsed, setCollapsed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [expandedBurndown, setExpandedBurndown] = useState<number | null>(null);
  const [newName, setNewName] = useState("");
  const [newGoal, setNewGoal] = useState("");
  const [newStart, setNewStart] = useState("");
  const [newEnd, setNewEnd] = useState("");
  const [saving, setSaving] = useState(false);

  const activeSprint = sprints.find((s) => s.status === "active");

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setSaving(true);
    try {
      await onCreateSprint(newName.trim(), newGoal.trim(), newStart || null, newEnd || null);
      setNewName(""); setNewGoal(""); setNewStart(""); setNewEnd(""); setCreating(false);
    } finally {
      setSaving(false);
    }
  };

  if (collapsed) {
    return (
      <button
        onClick={() => setCollapsed(false)}
        className="flex items-center gap-2 rounded-2xl border border-[var(--stroke)] bg-white/80 px-4 py-2.5 text-xs font-semibold text-[var(--gray-text)] backdrop-blur hover:text-[var(--navy-dark)]"
      >
        <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
          <circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeWidth="1.2" />
          <path d="M4.5 7h5M7 4.5v5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
        Sprints
        {activeSprint && (
          <span className="ml-1 rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-600">
            {activeSprint.name}
          </span>
        )}
      </button>
    );
  }

  return (
    <div className="rounded-2xl border border-[var(--stroke)] bg-white/80 px-5 py-4 backdrop-blur">
      <div className="flex items-center justify-between mb-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-[var(--gray-text)]">Sprints</p>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setCreating((v) => !v)}
            className="text-[10px] font-semibold text-[var(--primary-blue)] hover:underline"
          >
            {creating ? "Cancel" : "+ New"}
          </button>
          <button
            onClick={() => setCollapsed(true)}
            className="text-[var(--gray-text)] hover:text-[var(--navy-dark)]"
            aria-label="Collapse sprints"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M11 9L7 5l-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>

      {/* Create form */}
      {creating && (
        <form onSubmit={handleCreate} className="mb-4 flex flex-col gap-2 rounded-xl border border-[var(--stroke)] bg-[var(--surface)] p-3">
          <input
            autoFocus
            placeholder="Sprint name *"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="rounded-lg border border-[var(--stroke)] px-3 py-1.5 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
            aria-label="Sprint name"
          />
          <input
            placeholder="Goal (optional)"
            value={newGoal}
            onChange={(e) => setNewGoal(e.target.value)}
            className="rounded-lg border border-[var(--stroke)] px-3 py-1.5 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
          />
          <div className="flex gap-2">
            <input type="date" value={newStart} onChange={(e) => setNewStart(e.target.value)}
              className="flex-1 rounded-lg border border-[var(--stroke)] px-2 py-1.5 text-xs text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
              aria-label="Sprint start date" />
            <input type="date" value={newEnd} onChange={(e) => setNewEnd(e.target.value)}
              className="flex-1 rounded-lg border border-[var(--stroke)] px-2 py-1.5 text-xs text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
              aria-label="Sprint end date" />
          </div>
          <button
            type="submit"
            disabled={saving || !newName.trim()}
            className="rounded-xl bg-[var(--primary-blue)] py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            {saving ? "Creating..." : "Create Sprint"}
          </button>
        </form>
      )}

      {/* Sprint list */}
      {sprints.length === 0 && !creating && (
        <p className="text-center text-xs text-[var(--gray-text)] py-2">No sprints yet. Create one to start planning.</p>
      )}

      {sprints.some((s) => s.status === "completed") && (
        <VelocityChart boardId={boardId} />
      )}

      <div className="flex flex-col gap-3">
        {sprints.map((sprint) => {
          const cfg = STATUS_CONFIG[sprint.status];
          const pct = sprint.total_cards > 0 ? Math.round((sprint.completed_cards / sprint.total_cards) * 100) : 0;
          const ptPct = sprint.total_points > 0 ? Math.round((sprint.completed_points / sprint.total_points) * 100) : 0;
          return (
            <div key={sprint.id} className="rounded-xl bg-[var(--surface)] px-3 py-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${cfg.cls}`}>{cfg.label}</span>
                    <span className="font-semibold text-sm text-[var(--navy-dark)] truncate">{sprint.name}</span>
                  </div>
                  {sprint.goal && (
                    <p className="mt-0.5 text-[10px] text-[var(--gray-text)] truncate">{sprint.goal}</p>
                  )}
                  {(sprint.start_date || sprint.end_date) && (
                    <p className="mt-0.5 text-[9px] text-[var(--gray-text)]">
                      {sprint.start_date ?? "?"} → {sprint.end_date ?? "?"}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  {sprint.status === "planned" && (
                    <button
                      onClick={() => onUpdateSprint(sprint.id, { status: "active" })}
                      className="rounded-lg bg-blue-500 px-2 py-0.5 text-[9px] font-bold text-white hover:opacity-90"
                    >
                      Start
                    </button>
                  )}
                  {sprint.status === "active" && (
                    <button
                      onClick={() => onUpdateSprint(sprint.id, { status: "completed" })}
                      className="rounded-lg bg-emerald-500 px-2 py-0.5 text-[9px] font-bold text-white hover:opacity-90"
                    >
                      Complete
                    </button>
                  )}
                  <button
                    onClick={() => onDeleteSprint(sprint.id)}
                    className="rounded-full p-0.5 text-[var(--gray-text)] hover:text-red-500"
                    aria-label={`Delete sprint ${sprint.name}`}
                  >
                    <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
                      <path d="M2 3h8M5 3V2h2v1M3 3l.5 7h5L9 3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                </div>
              </div>

              {/* Progress */}
              {sprint.total_cards > 0 && (
                <div className="mt-2">
                  <div className="flex justify-between text-[9px] text-[var(--gray-text)] mb-1">
                    <span>{sprint.completed_cards}/{sprint.total_cards} cards ({pct}%)</span>
                    {sprint.total_points > 0 && (
                      <span>{sprint.completed_points}/{sprint.total_points} SP ({ptPct}%)</span>
                    )}
                  </div>
                  <div className="h-1 w-full rounded-full bg-[var(--stroke)]">
                    <div
                      className={clsx("h-full rounded-full transition-all duration-500",
                        sprint.status === "completed" ? "bg-emerald-500" : "bg-blue-400")}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Burndown toggle */}
              {(sprint.start_date || sprint.total_cards > 0) && (
                <button
                  onClick={() => setExpandedBurndown(expandedBurndown === sprint.id ? null : sprint.id)}
                  className="mt-2 text-[9px] font-semibold text-[var(--primary-blue)] hover:underline"
                >
                  {expandedBurndown === sprint.id ? "Hide chart ▲" : "Burndown ▼"}
                </button>
              )}
              {expandedBurndown === sprint.id && (
                <BurndownChart sprintId={sprint.id} sprintName={sprint.name} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
