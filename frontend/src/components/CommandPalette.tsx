"use client";

import { useEffect, useRef, useState } from "react";
import type { BoardData, Card } from "@/lib/kanban";
import type { ApiBoardSummary } from "@/lib/api";

interface Action {
  id: string;
  icon: string;
  label: string;
  description?: string;
  onSelect: () => void;
}

interface Props {
  board: BoardData | null;
  boards: ApiBoardSummary[];
  activeBoardId: number | null;
  onClose: () => void;
  onSelectBoard: (id: number) => void;
  onCreateBoard: () => void;
  onCreateCard: () => void;
  onCreateSprint: () => void;
}

export const CommandPalette = ({
  board,
  boards,
  activeBoardId,
  onClose,
  onSelectBoard,
  onCreateBoard,
  onCreateCard,
  onCreateSprint,
}: Props) => {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Build action list
  const actions: Action[] = [
    { id: "new-card", icon: "🃏", label: "New Card", description: "Add a card to the first column", onSelect: () => { onCreateCard(); onClose(); } },
    { id: "new-sprint", icon: "⚡", label: "New Sprint", description: "Create a sprint", onSelect: () => { onCreateSprint(); onClose(); } },
    { id: "new-board", icon: "📋", label: "New Board", description: "Create a board", onSelect: () => { onCreateBoard(); onClose(); } },
  ];

  // Board items
  boards.forEach((b) => {
    if (b.id !== activeBoardId) {
      actions.push({
        id: `board-${b.id}`,
        icon: "📌",
        label: b.name,
        description: `${b.card_count} cards · Switch board`,
        onSelect: () => { onSelectBoard(b.id); onClose(); },
      });
    }
  });

  // Card items
  if (board) {
    board.columns.forEach((col) => {
      col.cardIds.forEach((cardId) => {
        const card = board.cards[cardId];
        if (!card) return;
        actions.push({
          id: `card-${card.id}`,
          icon: card.priority === "urgent" ? "🔴" : card.priority === "high" ? "🟠" : "🟡",
          label: card.title,
          description: col.title + (card.assignee ? ` · ${card.assignee}` : ""),
          onSelect: () => {
            // Scroll to and highlight card
            const el = document.querySelector(`[data-testid="card-${card.id}"]`);
            el?.scrollIntoView({ behavior: "smooth", block: "center" });
            onClose();
          },
        });
      });
    });
  }

  const q = query.trim().toLowerCase();
  const filtered = q
    ? actions.filter(
        (a) =>
          a.label.toLowerCase().includes(q) ||
          (a.description ?? "").toLowerCase().includes(q)
      )
    : actions;

  const clampedSelected = Math.min(selected, Math.max(filtered.length - 1, 0));

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelected((s) => Math.min(s + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelected((s) => Math.max(s - 1, 0));
    } else if (e.key === "Enter") {
      filtered[clampedSelected]?.onSelect();
    } else if (e.key === "Escape") {
      onClose();
    }
  };

  // Scroll selected item into view
  useEffect(() => {
    const el = listRef.current?.children[clampedSelected] as HTMLElement | undefined;
    el?.scrollIntoView({ block: "nearest" });
  }, [clampedSelected]);

  useEffect(() => {
    setSelected(0);
  }, [query]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh] bg-black/40 backdrop-blur-sm"
      onPointerDown={onClose}
    >
      <div
        className="w-full max-w-lg mx-4 rounded-2xl border border-[var(--stroke)] bg-white shadow-2xl overflow-hidden"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Search input */}
        <div className="flex items-center gap-3 border-b border-[var(--stroke)] px-4 py-3">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" className="flex-shrink-0 text-[var(--gray-text)]">
            <circle cx="6.5" cy="6.5" r="4.5" stroke="currentColor" strokeWidth="1.5" />
            <path d="M10 10l3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search cards, switch boards, run actions…"
            className="flex-1 bg-transparent text-sm text-[var(--navy-dark)] outline-none placeholder:text-[var(--gray-text)]"
            aria-label="Command palette search"
          />
          <kbd className="rounded border border-[var(--stroke)] bg-[var(--surface)] px-1.5 py-0.5 text-[9px] font-mono text-[var(--gray-text)]">
            ESC
          </kbd>
        </div>

        {/* Results */}
        <ul
          ref={listRef}
          className="max-h-80 overflow-y-auto py-1"
          role="listbox"
          aria-label="Command palette results"
        >
          {filtered.length === 0 && (
            <li className="px-4 py-8 text-center text-sm text-[var(--gray-text)]">
              No results for "{query}"
            </li>
          )}
          {filtered.map((item, i) => (
            <li
              key={item.id}
              role="option"
              aria-selected={i === clampedSelected}
              className={`flex cursor-pointer items-center gap-3 px-4 py-2.5 transition-colors ${
                i === clampedSelected
                  ? "bg-[var(--primary-blue)]/8 text-[var(--navy-dark)]"
                  : "text-[var(--navy-dark)] hover:bg-[var(--surface)]"
              }`}
              onPointerDown={(e) => { e.preventDefault(); item.onSelect(); }}
            >
              <span className="text-base leading-none">{item.icon}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{item.label}</p>
                {item.description && (
                  <p className="truncate text-[10px] text-[var(--gray-text)]">{item.description}</p>
                )}
              </div>
            </li>
          ))}
        </ul>

        {/* Footer */}
        <div className="flex items-center gap-4 border-t border-[var(--stroke)] bg-[var(--surface)] px-4 py-2">
          <span className="flex items-center gap-1 text-[9px] text-[var(--gray-text)]">
            <kbd className="rounded border border-[var(--stroke)] bg-white px-1 py-0.5 font-mono">↑↓</kbd> navigate
          </span>
          <span className="flex items-center gap-1 text-[9px] text-[var(--gray-text)]">
            <kbd className="rounded border border-[var(--stroke)] bg-white px-1 py-0.5 font-mono">↵</kbd> select
          </span>
          <span className="flex items-center gap-1 text-[9px] text-[var(--gray-text)]">
            <kbd className="rounded border border-[var(--stroke)] bg-white px-1 py-0.5 font-mono">⌘K</kbd> toggle
          </span>
        </div>
      </div>
    </div>
  );
};
