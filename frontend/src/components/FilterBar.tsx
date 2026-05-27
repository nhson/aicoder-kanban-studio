"use client";

import type { ApiLabel } from "@/lib/api";
import type { Priority } from "@/lib/kanban";

export interface FilterState {
  search: string;
  priority: Priority | "all";
  labelId: number | null;
  showOverdueOnly: boolean;
  sprintId: number | null;
}

interface SprintOption {
  id: number;
  name: string;
}

interface Props {
  filters: FilterState;
  labels: ApiLabel[];
  sprints?: SprintOption[];
  totalCards: number;
  visibleCards: number;
  onChange: (f: FilterState) => void;
  onOpenLabelManager: () => void;
}

const PRIORITY_OPTIONS: { value: Priority | "all"; label: string }[] = [
  { value: "all", label: "All priorities" },
  { value: "urgent", label: "Urgent" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
  { value: "none", label: "No priority" },
];

export const FilterBar = ({
  filters,
  labels,
  sprints = [],
  totalCards,
  visibleCards,
  onChange,
  onOpenLabelManager,
}: Props) => {
  const hasActiveFilter =
    filters.search !== "" ||
    filters.priority !== "all" ||
    filters.labelId !== null ||
    filters.showOverdueOnly ||
    filters.sprintId !== null;

  const reset = () =>
    onChange({ search: "", priority: "all", labelId: null, showOverdueOnly: false, sprintId: null });

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--stroke)] bg-white/80 px-4 py-3 backdrop-blur">
      {/* Search */}
      <div className="relative flex-1 min-w-[160px]">
        <svg className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--gray-text)]" width="14" height="14" viewBox="0 0 14 14" fill="none">
          <circle cx="6" cy="6" r="4.5" stroke="currentColor" strokeWidth="1.2" />
          <path d="M10 10l2.5 2.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
        <input
          type="text"
          placeholder="Search cards..."
          value={filters.search}
          onChange={(e) => onChange({ ...filters, search: e.target.value })}
          className="w-full rounded-xl border border-[var(--stroke)] bg-[var(--surface)] py-1.5 pl-8 pr-3 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
          aria-label="Search cards"
        />
      </div>

      {/* Priority filter */}
      <select
        value={filters.priority}
        onChange={(e) => onChange({ ...filters, priority: e.target.value as Priority | "all" })}
        className="rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
        aria-label="Filter by priority"
      >
        {PRIORITY_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>

      {/* Label filter */}
      <select
        value={filters.labelId ?? ""}
        onChange={(e) => onChange({ ...filters, labelId: e.target.value ? Number(e.target.value) : null })}
        className="rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
        aria-label="Filter by label"
      >
        <option value="">All labels</option>
        {labels.map((l) => (
          <option key={l.id} value={l.id}>{l.name}</option>
        ))}
      </select>

      {/* Sprint filter */}
      {sprints.length > 0 && (
        <select
          value={filters.sprintId ?? ""}
          onChange={(e) => onChange({ ...filters, sprintId: e.target.value ? Number(e.target.value) : null })}
          className="rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
          aria-label="Filter by sprint"
        >
          <option value="">All sprints</option>
          {sprints.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      )}

      {/* Overdue toggle */}
      <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3 py-1.5 text-sm">
        <input
          type="checkbox"
          checked={filters.showOverdueOnly}
          onChange={(e) => onChange({ ...filters, showOverdueOnly: e.target.checked })}
          className="accent-red-500"
        />
        <span className="text-xs font-semibold text-[var(--navy-dark)]">Overdue</span>
      </label>

      {/* Label management */}
      <button
        onClick={onOpenLabelManager}
        className="flex items-center gap-1.5 rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--gray-text)] transition-colors hover:border-[var(--primary-blue)] hover:text-[var(--primary-blue)]"
        aria-label="Manage labels"
      >
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
          <path d="M1.5 6C1.5 3.5 3.5 1.5 6 1.5h2L10 3.5l-5 5H3.5C2.4 8.5 1.5 7.4 1.5 6z" stroke="currentColor" strokeWidth="1.2" />
          <circle cx="4.5" cy="6" r="0.75" fill="currentColor" />
        </svg>
        Labels
      </button>

      {/* Active filter indicator + clear */}
      {hasActiveFilter && (
        <div className="flex items-center gap-2">
          <span className="text-xs text-[var(--gray-text)]">
            {visibleCards}/{totalCards} cards
          </span>
          <button
            onClick={reset}
            className="rounded-xl bg-[var(--navy-dark)] px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-80"
            aria-label="Clear all filters"
          >
            Clear
          </button>
        </div>
      )}
    </div>
  );
};
