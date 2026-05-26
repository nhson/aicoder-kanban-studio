import { useState } from "react";
import clsx from "clsx";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { Card, Column, Label, Priority } from "@/lib/kanban";
import { KanbanCard } from "@/components/KanbanCard";
import { NewCardForm } from "@/components/NewCardForm";

type KanbanColumnProps = {
  column: Column;
  cards: Card[];
  onRename: (columnId: string, title: string) => void;
  onAddCard: (columnId: string, title: string, details: string, priority: Priority, dueDate: string | null, storyPoints: number | null) => void;
  onDeleteCard: (columnId: string, cardId: string) => void;
  onUpdateCard: (cardId: string, title: string, details: string, priority: Priority, dueDate: string | null, storyPoints: number | null) => void;
  onDeleteColumn?: (columnId: string) => void;
  onAssignLabel?: (cardId: string, labelId: number) => void;
  onUnassignLabel?: (cardId: string, labelId: number) => void;
  boardLabels?: Label[];
  isOver: boolean;
  canDelete?: boolean;
};

export const KanbanColumn = ({
  column,
  cards,
  onRename,
  onAddCard,
  onDeleteCard,
  onUpdateCard,
  onDeleteColumn,
  onAssignLabel,
  onUnassignLabel,
  boardLabels = [],
  isOver,
  canDelete = false,
}: KanbanColumnProps) => {
  const { setNodeRef } = useDroppable({ id: column.id });
  const [confirmDelete, setConfirmDelete] = useState(false);

  const totalPoints = cards.reduce((sum, c) => sum + (c.story_points ?? 0), 0);

  return (
    <section
      ref={setNodeRef}
      className={clsx(
        "flex min-h-[480px] flex-col rounded-3xl border border-[var(--stroke)] bg-[var(--surface-strong)] p-4 shadow-[var(--shadow)] transition",
        isOver && "ring-2 ring-[var(--accent-yellow)]"
      )}
      data-testid={`column-${column.id}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <div className="h-1.5 w-8 rounded-full bg-[var(--accent-yellow)]" />
            <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--gray-text)]">
              {cards.length} cards
              {totalPoints > 0 && ` · ${totalPoints} SP`}
            </span>
          </div>
          <input
            value={column.title}
            onChange={(e) => onRename(column.id, e.target.value)}
            className="mt-2 w-full bg-transparent font-display text-base font-semibold text-[var(--navy-dark)] outline-none"
            aria-label="Column title"
          />
        </div>
        {canDelete && onDeleteColumn && (
          <button
            onClick={() => setConfirmDelete(true)}
            className="mt-1 flex-shrink-0 rounded-full p-1.5 text-[var(--gray-text)] transition-colors hover:bg-red-50 hover:text-red-500"
            aria-label={`Delete column ${column.title}`}
            title="Delete column"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
              <path d="M2 3h8M5 3V2h2v1M3 3l.5 7h5L9 3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
      </div>

      <div className="mt-3 flex flex-1 flex-col gap-2.5">
        <SortableContext items={column.cardIds} strategy={verticalListSortingStrategy}>
          {cards.map((card) => (
            <KanbanCard
              key={card.id}
              card={card}
              boardLabels={boardLabels}
              onDelete={(cardId) => onDeleteCard(column.id, cardId)}
              onUpdate={onUpdateCard}
              onAssignLabel={onAssignLabel}
              onUnassignLabel={onUnassignLabel}
            />
          ))}
        </SortableContext>
        {cards.length === 0 && (
          <div className="flex flex-1 items-center justify-center rounded-2xl border border-dashed border-[var(--stroke)] px-3 py-6 text-center text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--gray-text)]">
            Drop here
          </div>
        )}
      </div>

      <NewCardForm
        onAdd={(title, details, priority, dueDate, storyPoints) =>
          onAddCard(column.id, title, details, priority, dueDate, storyPoints)
        }
      />

      {/* Delete column confirmation */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm"
          onClick={() => setConfirmDelete(false)}
        >
          <div
            className="mx-4 w-full max-w-sm rounded-[24px] border border-[var(--stroke)] bg-white p-6 shadow-[var(--shadow)]"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-lg font-semibold text-[var(--navy-dark)]">Delete column?</h3>
            <p className="mt-2 text-sm text-[var(--gray-text)]">
              This will delete <strong>{column.title}</strong> and all {cards.length} card{cards.length !== 1 ? "s" : ""} in it.
            </p>
            <div className="mt-5 flex gap-3">
              <button
                onClick={() => { onDeleteColumn!(column.id); setConfirmDelete(false); }}
                className="flex-1 rounded-xl bg-red-500 py-2.5 text-sm font-semibold text-white hover:opacity-90"
              >
                Delete
              </button>
              <button
                onClick={() => setConfirmDelete(false)}
                className="flex-1 rounded-xl border border-[var(--stroke)] py-2.5 text-sm font-semibold text-[var(--gray-text)] hover:border-[var(--navy-dark)]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
