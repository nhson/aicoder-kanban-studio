"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { KanbanColumn } from "@/components/KanbanColumn";
import { KanbanCardPreview } from "@/components/KanbanCardPreview";
import { AIChatWidget } from "@/components/AIChatWidget";
import { moveCard, type BoardData } from "@/lib/kanban";
import {
  apiBoardToState,
  getBoard,
  renameColumn as apiRenameColumn,
  createCard as apiCreateCard,
  updateCard as apiUpdateCard,
  deleteCard as apiDeleteCard,
  moveCard as apiMoveCard,
  ApiError,
} from "@/lib/api";

interface Props {
  onLogout: () => void;
  onSessionExpired: () => void;
}

export const KanbanBoard = ({ onLogout, onSessionExpired }: Props) => {
  const [board, setBoard] = useState<BoardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [overColumnId, setOverColumnId] = useState<string | null>(null);
  const renameTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showError = (msg: string) => {
    setError(msg);
    setTimeout(() => setError(null), 5000);
  };

  const handleApiError = (e: unknown, msg: string) => {
    if (e instanceof ApiError && e.status === 401) {
      onSessionExpired();
    } else {
      showError(msg);
    }
  };

  const handleBoardUpdate = async () => {
    try {
      setBoard(apiBoardToState(await getBoard()));
    } catch {
      showError("Failed to refresh board after AI update.");
    }
  };

  useEffect(() => {
    getBoard()
      .then((api) => setBoard(apiBoardToState(api)))
      .catch(() => setError("Failed to load board."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    return () => {
      if (renameTimerRef.current) clearTimeout(renameTimerRef.current);
    };
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  );

  const cardsById = board?.cards ?? {};

  // Prefer cards over columns when both are under the pointer; fall back to
  // center distance so drops on empty columns are always detected.
  const collisionDetection: CollisionDetection = useCallback(
    (args) => {
      const columns = board?.columns ?? [];
      const pointerHits = pointerWithin(args);
      if (pointerHits.length > 0) {
        const cardHits = pointerHits.filter(
          ({ id }) => !columns.some((c) => c.id === id)
        );
        return cardHits.length > 0 ? cardHits : pointerHits;
      }
      return closestCenter(args);
    },
    [board]
  );

  const findColumnId = (id: string): string | null => {
    if (!board) return null;
    if (board.columns.some((c) => c.id === id)) return id;
    return board.columns.find((c) => c.cardIds.includes(id))?.id ?? null;
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveCardId(event.active.id as string);
  };

  const handleDragOver = (event: DragOverEvent) => {
    setOverColumnId(event.over ? findColumnId(event.over.id as string) : null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveCardId(null);
    setOverColumnId(null);
    if (!over || active.id === over.id || !board) return;

    const activeId = active.id as string;
    const overId = over.id as string;

    const newColumns = moveCard(board.columns, activeId, overId);
    setBoard({ ...board, columns: newColumns });

    const newColumn = newColumns.find((col) => col.cardIds.includes(activeId));
    if (newColumn) {
      const position = newColumn.cardIds.indexOf(activeId);
      apiMoveCard(activeId, newColumn.id, position).catch((e) =>
        handleApiError(e, "Failed to save card position.")
      );
    }
  };

  const handleRenameColumn = (columnId: string, title: string) => {
    setBoard((prev) =>
      prev
        ? {
            ...prev,
            columns: prev.columns.map((col) =>
              col.id === columnId ? { ...col, title } : col
            ),
          }
        : null
    );
    if (renameTimerRef.current) clearTimeout(renameTimerRef.current);
    renameTimerRef.current = setTimeout(() => {
      apiRenameColumn(columnId, title).catch((e) =>
        handleApiError(e, "Failed to save column name.")
      );
    }, 500);
  };

  const handleAddCard = async (columnId: string, title: string, details: string) => {
    if (!board) return;
    try {
      const apiCard = await apiCreateCard(columnId, title, details);
      const id = `card-${apiCard.id}`;
      setBoard((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          cards: {
            ...prev.cards,
            [id]: { id, title: apiCard.title, details: apiCard.details },
          },
          columns: prev.columns.map((col) =>
            col.id === columnId
              ? { ...col, cardIds: [...col.cardIds, id] }
              : col
          ),
        };
      });
    } catch (e) {
      handleApiError(e, "Failed to add card.");
    }
  };

  const handleUpdateCard = async (cardId: string, title: string, details: string) => {
    const prev = board?.cards[cardId];
    setBoard((b) => {
      if (!b) return null;
      return { ...b, cards: { ...b.cards, [cardId]: { ...b.cards[cardId], title, details } } };
    });
    try {
      await apiUpdateCard(cardId, title, details);
    } catch (e) {
      if (prev) setBoard((b) => b ? { ...b, cards: { ...b.cards, [cardId]: prev } } : null);
      handleApiError(e, "Failed to update card.");
    }
  };

  const handleDeleteCard = async (columnId: string, cardId: string) => {
    if (!board) return;
    try {
      await apiDeleteCard(cardId);
      setBoard((prev) => {
        if (!prev) return null;
        const { [cardId]: _, ...rest } = prev.cards;
        return {
          ...prev,
          cards: rest,
          columns: prev.columns.map((col) =>
            col.id === columnId
              ? { ...col, cardIds: col.cardIds.filter((id) => id !== cardId) }
              : col
          ),
        };
      });
    } catch (e) {
      handleApiError(e, "Failed to delete card.");
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-[var(--gray-text)]">Loading board...</p>
      </div>
    );
  }

  if (!board) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-red-500">{error ?? "Something went wrong."}</p>
      </div>
    );
  }

  const activeCard = activeCardId ? cardsById[activeCardId] : null;

  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute left-0 top-0 h-[420px] w-[420px] -translate-x-1/3 -translate-y-1/3 rounded-full bg-[radial-gradient(circle,_rgba(32,157,215,0.25)_0%,_rgba(32,157,215,0.05)_55%,_transparent_70%)]" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-[520px] w-[520px] translate-x-1/4 translate-y-1/4 rounded-full bg-[radial-gradient(circle,_rgba(117,57,145,0.18)_0%,_rgba(117,57,145,0.05)_55%,_transparent_75%)]" />

      <main className="relative mx-auto flex min-h-screen max-w-[1500px] flex-col gap-10 px-6 pb-16 pt-12">
        <header className="flex flex-col gap-6 rounded-[32px] border border-[var(--stroke)] bg-white/80 p-8 shadow-[var(--shadow)] backdrop-blur">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.35em] text-[var(--gray-text)]">
                Single Board Kanban
              </p>
              <h1 className="mt-3 font-display text-4xl font-semibold text-[var(--navy-dark)]">
                Kanban Studio
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-[var(--gray-text)]">
                Keep momentum visible. Rename columns, drag cards between stages,
                and capture quick notes without getting buried in settings.
              </p>
            </div>
            <div className="flex items-start gap-4">
              <div className="rounded-2xl border border-[var(--stroke)] bg-[var(--surface)] px-5 py-4">
                <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[var(--gray-text)]">
                  Focus
                </p>
                <p className="mt-2 text-lg font-semibold text-[var(--primary-blue)]">
                  One board. Five columns. Zero clutter.
                </p>
              </div>
              <button
                onClick={onLogout}
                className="rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--gray-text)] transition-colors hover:border-[var(--navy-dark)] hover:text-[var(--navy-dark)]"
              >
                Sign out
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            {board.columns.map((column) => (
              <div
                key={column.id}
                className="flex items-center gap-2 rounded-full border border-[var(--stroke)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--navy-dark)]"
              >
                <span className="h-2 w-2 rounded-full bg-[var(--accent-yellow)]" />
                {column.title}
              </div>
            ))}
          </div>
        </header>

        {error && (
          <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3">
            <p className="text-sm text-red-600">{error}</p>
            <button
              onClick={() => setError(null)}
              className="text-sm text-red-400 hover:text-red-600"
            >
              Dismiss
            </button>
          </div>
        )}

        <DndContext
          sensors={sensors}
          collisionDetection={collisionDetection}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
        >
          <section className="grid gap-6 lg:grid-cols-5">
            {board.columns.map((column) => (
              <KanbanColumn
                key={column.id}
                column={column}
                cards={column.cardIds.map((cardId) => board.cards[cardId])}
                onRename={handleRenameColumn}
                onAddCard={handleAddCard}
                onDeleteCard={handleDeleteCard}
                onUpdateCard={handleUpdateCard}
                isOver={overColumnId === column.id}
              />
            ))}
          </section>
          <DragOverlay>
            {activeCard ? (
              <div className="w-[260px]">
                <KanbanCardPreview card={activeCard} />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>

        <AIChatWidget onBoardUpdate={handleBoardUpdate} />
      </main>
    </div>
  );
};
