import { useState } from "react";
import clsx from "clsx";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { Card, Column, Label, Priority, Sprint } from "@/lib/kanban";
import { KanbanCard } from "@/components/KanbanCard";
import { NewCardForm } from "@/components/NewCardForm";

type KanbanColumnProps = {
  column: Column;
  cards: Card[];
  onRename: (columnId: string, title: string) => void;
  onAddCard: (columnId: string, title: string, details: string, priority: Priority, dueDate: string | null, storyPoints: number | null) => void;
  onDeleteCard: (columnId: string, cardId: string) => void;
  onUpdateCard: (cardId: string, title: string, details: string, priority: Priority, dueDate: string | null, storyPoints: number | null, assignee: string | null) => void;
  onSetWipLimit?: (columnId: string, limit: number | null) => void;
  onDeleteColumn?: (columnId: string) => void;
  onAssignLabel?: (cardId: string, labelId: number) => void;
  onUnassignLabel?: (cardId: string, labelId: number) => void;
  boardLabels?: Label[];
  sprints?: Sprint[];
  onAssignSprint?: (cardId: string, sprintId: number | null) => void;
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
  onSetWipLimit,
  onAssignLabel,
  onUnassignLabel,
  boardLabels = [],
  sprints = [],
  onAssignSprint,
  isOver,
  canDelete = false,
}: KanbanColumnProps) => {
  const { setNodeRef } = useDroppable({ id: column.id });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editingWip, setEditingWip] = useState(false);
  const [wipInput, setWipInput] = useState(column.wip_limit != null ? String(column.wip_limit) : "");

  const totalPoints = cards.reduce((sum, c) => sum + (c.story_points ?? 0), 0);
  const wipExceeded = column.wip_limit != null && cards.length > column.wip_limit;

  return (
    <section
      ref={setNodeRef}
      className={clsx(
        "flex min-h-[480px] flex-col rounded-3xl border bg-[var(--surface-strong)] p-4 shadow-[var(--shadow)] transition",
        wipExceeded ? "border-red-300" : "border-[var(--stroke)]",
        isOver && "ring-2 ring-[var(--accent-yellow)]"
      )}
      data-testid={`column-${column.id}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <div className="h-1.5 w-8 rounded-full bg-[var(--accent-yellow)]" />
            <span className={clsx(
              "text-[10px] font-semibold uppercase tracking-[0.2em]",
              wipExceeded ? "text-red-500" : "text-[var(--gray-text)]"
            )}>
              {cards.length}{column.wip_limit != null ? `/${column.wip_limit}` : ""} cards
              {totalPoints > 0 && ` · ${totalPoints} SP`}
            </span>
            {wipExceeded && (
              <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-[9px] font-bold text-red-600">WIP!</span>
            )}
          </div>
          <input
            value={column.title}
            onChange={(e) => onRename(column.id, e.target.value)}
            className="mt-2 w-full bg-transparent font-display text-base font-semibold text-[var(--navy-dark)] outline-none"
            aria-label="Column title"
          />
          {/* WIP limit control */}
          {onSetWipLimit && (
            <div className="mt-1 flex items-center gap-1">
              {editingWip ? (
                <>
                  <input
                    type="number"
                    min="1"
                    max="99"
                    placeholder="Limit"
                    value={wipInput}
                    onChange={(e) => setWipInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        const v = wipInput ? parseInt(wipInput, 10) : null;
                        onSetWipLimit(column.id, isNaN(v as number) ? null : v);
                        setEditingWip(false);
                      }
                      if (e.key === "Escape") setEditingWip(false);
                    }}
                    onBlur={() => {
                      const v = wipInput ? parseInt(wipInput, 10) : null;
                      onSetWipLimit(column.id, isNaN(v as number) ? null : v);
                      setEditingWip(false);
                    }}
                    autoFocus
                    className="w-16 rounded-lg border border-[var(--stroke)] px-2 py-0.5 text-[10px] text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
                    aria-label="WIP limit"
                  />
                  {wipInput && (
                    <button
                      type="button"
                      onClick={() => { onSetWipLimit(column.id, null); setWipInput(""); setEditingWip(false); }}
                      className="text-[9px] text-[var(--gray-text)] hover:text-red-500"
                    >
                      clear
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => { setWipInput(column.wip_limit != null ? String(column.wip_limit) : ""); setEditingWip(true); }}
                  className="text-[9px] text-[var(--gray-text)] hover:text-[var(--primary-blue)]"
                  title="Set WIP limit"
                >
                  {column.wip_limit != null ? `WIP: ${column.wip_limit}` : "+ WIP limit"}
                </button>
              )}
            </div>
          )}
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
              sprints={sprints}
              onDelete={(cardId) => onDeleteCard(column.id, cardId)}
              onUpdate={onUpdateCard}
              onAssignLabel={onAssignLabel}
              onUnassignLabel={onUnassignLabel}
              onAssignSprint={onAssignSprint}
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
