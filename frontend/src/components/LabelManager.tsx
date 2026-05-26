"use client";

import { useState } from "react";
import type { ApiLabel } from "@/lib/api";

const PRESET_COLORS = [
  "#ef4444", "#f97316", "#eab308", "#22c55e",
  "#06b6d4", "#3b82f6", "#8b5cf6", "#ec4899",
];

interface Props {
  labels: ApiLabel[];
  onCreateLabel: (name: string, color: string) => Promise<void>;
  onDeleteLabel: (id: number) => Promise<void>;
  onClose: () => void;
}

export const LabelManager = ({ labels, onCreateLabel, onDeleteLabel, onClose }: Props) => {
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState(PRESET_COLORS[5]);
  const [creating, setCreating] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    try {
      await onCreateLabel(newName.trim(), newColor);
      setNewName("");
      setNewColor(PRESET_COLORS[5]);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="mx-4 w-full max-w-sm rounded-[24px] border border-[var(--stroke)] bg-white p-6 shadow-[var(--shadow)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display text-lg font-semibold text-[var(--navy-dark)]">Labels</h3>
          <button
            onClick={onClose}
            className="rounded-full p-1.5 text-[var(--gray-text)] hover:bg-[var(--surface)]"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M11 3L3 11M3 3l8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {/* Existing labels */}
        <ul className="mt-4 flex flex-col gap-2">
          {labels.length === 0 && (
            <li className="text-center text-sm text-[var(--gray-text)] py-2">No labels yet</li>
          )}
          {labels.map((label) => (
            <li key={label.id} className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="h-3.5 w-3.5 rounded-full flex-shrink-0" style={{ backgroundColor: label.color }} />
                <span className="text-sm font-medium text-[var(--navy-dark)]">{label.name}</span>
              </div>
              <button
                onClick={() => onDeleteLabel(label.id)}
                className="rounded-full p-1 text-[var(--gray-text)] hover:bg-red-50 hover:text-red-500"
                aria-label={`Delete label ${label.name}`}
              >
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                  <path d="M2 3h8M5 3V2h2v1M3 3l.5 7h5L9 3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </li>
          ))}
        </ul>

        {/* Create new label */}
        <form onSubmit={handleCreate} className="mt-5 flex flex-col gap-3 border-t border-[var(--stroke)] pt-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--gray-text)]">New Label</p>
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Label name..."
            className="rounded-xl border border-[var(--stroke)] px-3 py-2 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
          />
          <div className="flex gap-2">
            {PRESET_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setNewColor(c)}
                className="h-6 w-6 rounded-full transition-transform hover:scale-110"
                style={{ backgroundColor: c, outline: newColor === c ? `2px solid ${c}` : "none", outlineOffset: "2px" }}
                aria-label={`Color ${c}`}
              />
            ))}
          </div>
          <button
            type="submit"
            disabled={creating || !newName.trim()}
            className="rounded-xl bg-[var(--primary-blue)] py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {creating ? "Creating..." : "Create label"}
          </button>
        </form>
      </div>
    </div>
  );
};
