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
import { BoardSidebar } from "@/components/BoardSidebar";
import { FilterBar, type FilterState } from "@/components/FilterBar";
import { BoardStats } from "@/components/BoardStats";
import { LabelManager } from "@/components/LabelManager";
import { SprintPanel } from "@/components/SprintPanel";
import { UserSettings } from "@/components/UserSettings";
import { CommandPalette } from "@/components/CommandPalette";
import { ActivityLog } from "@/components/ActivityLog";
import { KeyboardShortcutsModal } from "@/components/KeyboardShortcutsModal";
import { moveCard, type BoardData, type Label, type Sprint } from "@/lib/kanban";
import {
  apiBoardToState,
  getBoard,
  listBoards,
  getProfile,
  updateProfile,
  type ApiUserProfile,
  createBoard,
  renameBoard,
  deleteBoard,
  renameColumn as apiRenameColumn,
  createCard as apiCreateCard,
  updateCard as apiUpdateCard,
  deleteCard as apiDeleteCard,
  moveCard as apiMoveCard,
  addColumn as apiAddColumn,
  deleteColumn as apiDeleteColumn,
  assignLabel as apiAssignLabel,
  unassignLabel as apiUnassignLabel,
  createLabel as apiCreateLabel,
  deleteLabel as apiDeleteLabel,
  setWipLimit as apiSetWipLimit,
  listSprints as apiListSprints,
  createSprint as apiCreateSprint,
  updateSprint as apiUpdateSprint,
  deleteSprint as apiDeleteSprint,
  assignCardToSprint as apiAssignCardToSprint,
  ApiError,
  type ApiBoardSummary,
} from "@/lib/api";
import type { Priority } from "@/lib/kanban";

interface Props {
  onLogout: () => void;
  onSessionExpired: () => void;
  username: string;
}

function isOverdue(due: string | null): boolean {
  if (!due) return false;
  return new Date(due) < new Date(new Date().toDateString());
}

function applyFilters(board: BoardData, filters: FilterState): BoardData {
  const hasFilter =
    filters.search !== "" ||
    filters.priority !== "all" ||
    filters.labelId !== null ||
    filters.showOverdueOnly ||
    filters.sprintId !== null;
  if (!hasFilter) return board;

  const visibleIds = new Set(
    Object.values(board.cards)
      .filter((card) => {
        if (filters.search) {
          const q = filters.search.toLowerCase();
          if (
            !card.title.toLowerCase().includes(q) &&
            !card.details.toLowerCase().includes(q)
          )
            return false;
        }
        if (filters.priority !== "all" && card.priority !== filters.priority)
          return false;
        if (
          filters.labelId !== null &&
          !card.labels.some((l) => l.id === filters.labelId)
        )
          return false;
        if (filters.showOverdueOnly && !isOverdue(card.due_date)) return false;
        if (filters.sprintId !== null && card.sprint_id !== filters.sprintId) return false;
        return true;
      })
      .map((c) => c.id)
  );

  return {
    ...board,
    columns: board.columns.map((col) => ({
      ...col,
      cardIds: col.cardIds.filter((id) => visibleIds.has(id)),
    })),
  };
}

export const KanbanBoard = ({ onLogout, onSessionExpired, username }: Props) => {
  const [boards, setBoards] = useState<ApiBoardSummary[]>([]);
  const [activeBoardId, setActiveBoardId] = useState<number | null>(null);
  const [board, setBoard] = useState<BoardData | null>(null);
  const [boardLabels, setBoardLabels] = useState<Label[]>([]);
  const [sprints, setSprints] = useState<Sprint[]>([]);
  const [profile, setProfile] = useState<ApiUserProfile>({ username, display_name: null });
  const [showLabelManager, setShowLabelManager] = useState(false);
  const [showUserSettings, setShowUserSettings] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [activityKey, setActivityKey] = useState(0);
  const [showShortcuts, setShowShortcuts] = useState(false);

  const bumpActivity = () => setActivityKey((k) => k + 1);
  const [filters, setFilters] = useState<FilterState>({
    search: "",
    priority: "all",
    labelId: null,
    showOverdueOnly: false,
    sprintId: null,
  });
  const [loading, setLoading] = useState(true);
  const [boardLoading, setBoardLoading] = useState(false);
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

  useEffect(() => {
    Promise.all([listBoards(), getProfile()])
      .then(([bs, prof]) => {
        setBoards(bs);
        setProfile(prof);
        if (bs.length > 0) setActiveBoardId(bs[0].id);
      })
      .catch(() => showError("Failed to load boards."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (activeBoardId === null) return;
    setBoardLoading(true);
    Promise.all([getBoard(activeBoardId), apiListSprints(activeBoardId)])
      .then(([api, sprintList]) => {
        setBoard(apiBoardToState(api));
        setBoardLabels(api.labels ?? []);
        setSprints(sprintList);
      })
      .catch((e) => handleApiError(e, "Failed to load board."))
      .finally(() => setBoardLoading(false));
  }, [activeBoardId]);

  useEffect(() => {
    return () => {
      if (renameTimerRef.current) clearTimeout(renameTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setShowCommandPalette((v) => !v);
      } else if (e.key === "?" && !["INPUT", "TEXTAREA"].includes((e.target as HTMLElement)?.tagName)) {
        setShowShortcuts((v) => !v);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const handleBoardUpdate = async () => {
    if (activeBoardId === null) return;
    try {
      const api = await getBoard(activeBoardId);
      setBoard(apiBoardToState(api));
      setBoardLabels(api.labels ?? []);
      const updated = await listBoards();
      setBoards(updated);
    } catch {
      showError("Failed to refresh board after AI update.");
    }
  };

  const handleSelectBoard = (id: number) => {
    setActiveBoardId(id);
    setBoard(null);
    setBoardLabels([]);
    setSprints([]);
    setFilters({ search: "", priority: "all", labelId: null, showOverdueOnly: false, sprintId: null });
  };

  const handleCreateBoard = async (name: string) => {
    try {
      await createBoard(name);
      const updated = await listBoards();
      setBoards(updated);
      const newBoard = updated.find((b) => b.name === name);
      if (newBoard) setActiveBoardId(newBoard.id);
    } catch (e) {
      handleApiError(e, "Failed to create board.");
    }
  };

  const handleRenameBoard = async (id: number, name: string) => {
    try {
      await renameBoard(id, name);
      setBoards((bs) => bs.map((b) => (b.id === id ? { ...b, name } : b)));
    } catch (e) {
      handleApiError(e, "Failed to rename board.");
    }
  };

  const handleDeleteBoard = async (id: number) => {
    try {
      await deleteBoard(id);
      const updated = await listBoards();
      setBoards(updated);
      if (activeBoardId === id && updated.length > 0) {
        setActiveBoardId(updated[0].id);
      }
    } catch (e) {
      handleApiError(e, "Failed to delete board.");
    }
  };

  const handleAssignLabel = async (cardId: string, labelId: number) => {
    try {
      await apiAssignLabel(cardId, labelId);
      const label = boardLabels.find((l) => l.id === labelId);
      if (!label) return;
      setBoard((b) => {
        if (!b) return null;
        const card = b.cards[cardId];
        if (!card || card.labels.some((l) => l.id === labelId)) return b;
        return {
          ...b,
          cards: {
            ...b.cards,
            [cardId]: { ...card, labels: [...card.labels, label] },
          },
        };
      });
    } catch (e) {
      handleApiError(e, "Failed to assign label.");
    }
  };

  const handleUnassignLabel = async (cardId: string, labelId: number) => {
    try {
      await apiUnassignLabel(cardId, labelId);
      setBoard((b) => {
        if (!b) return null;
        const card = b.cards[cardId];
        if (!card) return b;
        return {
          ...b,
          cards: {
            ...b.cards,
            [cardId]: { ...card, labels: card.labels.filter((l) => l.id !== labelId) },
          },
        };
      });
    } catch (e) {
      handleApiError(e, "Failed to unassign label.");
    }
  };

  const handleCreateLabel = async (name: string, color: string) => {
    try {
      const newLabel = await apiCreateLabel(name, color, activeBoardId ?? undefined);
      setBoardLabels((ls) => [...ls, newLabel]);
    } catch (e) {
      handleApiError(e, "Failed to create label.");
    }
  };

  const handleDeleteLabel = async (id: number) => {
    try {
      await apiDeleteLabel(id);
      setBoardLabels((ls) => ls.filter((l) => l.id !== id));
      setBoard((b) => {
        if (!b) return null;
        const newCards = Object.fromEntries(
          Object.entries(b.cards).map(([key, card]) => [
            key,
            { ...card, labels: card.labels.filter((l) => l.id !== id) },
          ])
        );
        return { ...b, cards: newCards };
      });
    } catch (e) {
      handleApiError(e, "Failed to delete label.");
    }
  };

  const handleCreateSprint = async (name: string, goal: string, startDate: string | null, endDate: string | null) => {
    try {
      const sprint = await apiCreateSprint(name, goal, startDate, endDate, activeBoardId ?? undefined);
      setSprints((ss) => [...ss, sprint]);
    } catch (e) {
      handleApiError(e, "Failed to create sprint.");
    }
  };

  const handleUpdateSprint = async (id: number, updates: Partial<Sprint>) => {
    try {
      const updated = await apiUpdateSprint(id, updates);
      setSprints((ss) => ss.map((s) => (s.id === id ? updated : s)));
      if (updates.status) bumpActivity();
    } catch (e) {
      handleApiError(e, "Failed to update sprint.");
    }
  };

  const handleDeleteSprint = async (id: number) => {
    try {
      await apiDeleteSprint(id);
      setSprints((ss) => ss.filter((s) => s.id !== id));
      setBoard((b) => {
        if (!b) return null;
        const newCards = Object.fromEntries(
          Object.entries(b.cards).map(([key, card]) => [
            key,
            card.sprint_id === id ? { ...card, sprint_id: null } : card,
          ])
        );
        return { ...b, cards: newCards };
      });
    } catch (e) {
      handleApiError(e, "Failed to delete sprint.");
    }
  };

  const handleAssignCardToSprint = async (cardId: string, sprintId: number | null) => {
    setBoard((b) => {
      if (!b) return null;
      return { ...b, cards: { ...b.cards, [cardId]: { ...b.cards[cardId], sprint_id: sprintId } } };
    });
    try {
      await apiAssignCardToSprint(cardId, sprintId);
      // Refresh sprint stats
      if (activeBoardId !== null) {
        apiListSprints(activeBoardId).then(setSprints).catch(() => {});
      }
    } catch (e) {
      handleApiError(e, "Failed to assign card to sprint.");
    }
  };

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  );

  const cardsById = board?.cards ?? {};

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
      const origColumn = board.columns.find((col) => col.cardIds.includes(activeId));
      apiMoveCard(activeId, newColumn.id, position)
        .then(() => { if (origColumn?.id !== newColumn.id) bumpActivity(); })
        .catch((e) => handleApiError(e, "Failed to save card position."));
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

  const handleAddColumn = async () => {
    try {
      const apiCol = await apiAddColumn("New Column", activeBoardId ?? undefined);
      const newColId = `col-${apiCol.id}`;
      setBoard((prev) =>
        prev
          ? {
              ...prev,
              columns: [
                ...prev.columns,
                { id: newColId, title: apiCol.title, cardIds: [], wip_limit: null },
              ],
            }
          : null
      );
    } catch (e) {
      handleApiError(e, "Failed to add column.");
    }
  };

  const handleDeleteColumn = async (columnId: string) => {
    try {
      await apiDeleteColumn(columnId);
      setBoard((prev) => {
        if (!prev) return null;
        const removedCardIds =
          prev.columns.find((c) => c.id === columnId)?.cardIds ?? [];
        const { ...restCards } = prev.cards;
        removedCardIds.forEach((id) => delete restCards[id]);
        return {
          ...prev,
          cards: restCards,
          columns: prev.columns.filter((c) => c.id !== columnId),
        };
      });
    } catch (e) {
      handleApiError(e, "Failed to delete column.");
    }
  };

  const handleAddCard = async (
    columnId: string,
    title: string,
    details: string,
    priority: Priority = "none",
    dueDate: string | null = null,
    storyPoints: number | null = null
  ) => {
    if (!board) return;
    try {
      const apiCard = await apiCreateCard(columnId, title, details, priority, dueDate, storyPoints);
      const id = `card-${apiCard.id}`;
      setBoard((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          cards: {
            ...prev.cards,
            [id]: {
              id,
              title: apiCard.title,
              details: apiCard.details,
              priority: apiCard.priority,
              due_date: apiCard.due_date,
              story_points: apiCard.story_points,
              assignee: apiCard.assignee ?? null,
              sprint_id: apiCard.sprint_id ?? null,
              labels: apiCard.labels ?? [],
              checklist: apiCard.checklist ?? [],
            },
          },
          columns: prev.columns.map((col) =>
            col.id === columnId ? { ...col, cardIds: [...col.cardIds, id] } : col
          ),
        };
      });
      setBoards((bs) =>
        bs.map((b) =>
          b.id === activeBoardId ? { ...b, card_count: b.card_count + 1 } : b
        )
      );
      bumpActivity();
    } catch (e) {
      handleApiError(e, "Failed to add card.");
    }
  };

  const handleUpdateCard = async (
    cardId: string,
    title: string,
    details: string,
    priority: Priority = "none",
    dueDate: string | null = null,
    storyPoints: number | null = null,
    assignee: string | null = null
  ) => {
    const prev = board?.cards[cardId];
    setBoard((b) => {
      if (!b) return null;
      return {
        ...b,
        cards: {
          ...b.cards,
          [cardId]: { ...b.cards[cardId], title, details, priority, due_date: dueDate, story_points: storyPoints, assignee },
        },
      };
    });
    try {
      await apiUpdateCard(cardId, title, details, priority, dueDate, storyPoints, assignee);
      bumpActivity();
    } catch (e) {
      if (prev)
        setBoard((b) => b ? { ...b, cards: { ...b.cards, [cardId]: prev } } : null);
      handleApiError(e, "Failed to update card.");
    }
  };

  const handleSetWipLimit = async (columnId: string, wipLimit: number | null) => {
    setBoard((b) => {
      if (!b) return null;
      return {
        ...b,
        columns: b.columns.map((c) => c.id === columnId ? { ...c, wip_limit: wipLimit } : c),
      };
    });
    try {
      await apiSetWipLimit(columnId, wipLimit);
    } catch (e) {
      handleApiError(e, "Failed to set WIP limit.");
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
      setBoards((bs) =>
        bs.map((b) =>
          b.id === activeBoardId
            ? { ...b, card_count: Math.max(0, b.card_count - 1) }
            : b
        )
      );
      bumpActivity();
    } catch (e) {
      handleApiError(e, "Failed to delete card.");
    }
  };

  const activeBoard = boards.find((b) => b.id === activeBoardId);
  const filteredBoard = board ? applyFilters(board, filters) : null;
  const totalCards = board ? Object.keys(board.cards).length : 0;
  const visibleCards = filteredBoard
    ? filteredBoard.columns.reduce((sum, col) => sum + col.cardIds.length, 0)
    : 0;
  const overdueCount = board
    ? Object.values(board.cards).filter((c) => isOverdue(c.due_date)).length
    : 0;

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-[var(--gray-text)]">Loading...</p>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden">
      <BoardSidebar
        boards={boards}
        activeBoardId={activeBoardId}
        onSelectBoard={handleSelectBoard}
        onCreateBoard={handleCreateBoard}
        onRenameBoard={handleRenameBoard}
        onDeleteBoard={handleDeleteBoard}
        username={username}
        displayName={profile.display_name}
        onLogout={onLogout}
        onOpenSettings={() => setShowUserSettings(true)}
      />

      <div className="relative flex flex-1 flex-col overflow-hidden">
        {/* Decorative gradients */}
        <div className="pointer-events-none absolute left-0 top-0 h-[320px] w-[320px] -translate-x-1/3 -translate-y-1/3 rounded-full bg-[radial-gradient(circle,_rgba(32,157,215,0.15)_0%,_rgba(32,157,215,0.03)_55%,_transparent_70%)]" />
        <div className="pointer-events-none absolute bottom-0 right-0 h-[420px] w-[420px] translate-x-1/4 translate-y-1/4 rounded-full bg-[radial-gradient(circle,_rgba(117,57,145,0.12)_0%,_rgba(117,57,145,0.03)_55%,_transparent_75%)]" />

        <div className="relative flex flex-1 flex-col overflow-auto px-6 pb-16 pt-8">
          {/* Board header */}
          <header className="mb-4 flex flex-col gap-4 rounded-[24px] border border-[var(--stroke)] bg-white/80 p-6 shadow-[var(--shadow)] backdrop-blur">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.35em] text-[var(--gray-text)]">
                  Active Board
                </p>
                <h2 className="mt-2 font-display text-3xl font-semibold text-[var(--navy-dark)]">
                  {activeBoard?.name ?? "Board"}
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {board?.columns.map((column) => (
                  <span
                    key={column.id}
                    className="flex items-center gap-1.5 rounded-full border border-[var(--stroke)] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--navy-dark)]"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-yellow)]" />
                    {column.title}
                  </span>
                ))}
                {overdueCount > 0 && (
                  <button
                    onClick={() => setFilters((f) => ({ ...f, showOverdueOnly: true }))}
                    className="flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3 py-1.5 text-[10px] font-semibold text-red-600 transition-colors hover:bg-red-100"
                    title="Show overdue cards"
                    aria-label={`${overdueCount} overdue cards`}
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
                    {overdueCount} overdue
                  </button>
                )}
                <button
                  onClick={() => setShowShortcuts(true)}
                  className="flex items-center justify-center rounded-full border border-[var(--stroke)] w-7 h-7 text-[11px] font-bold text-[var(--gray-text)] transition-colors hover:border-[var(--primary-blue)] hover:text-[var(--primary-blue)]"
                  title="Keyboard shortcuts (?)"
                  aria-label="Keyboard shortcuts"
                >
                  ?
                </button>
                <button
                  onClick={() => setShowCommandPalette(true)}
                  className="flex items-center gap-1.5 rounded-full border border-[var(--stroke)] px-3 py-1.5 text-[10px] font-semibold text-[var(--gray-text)] transition-colors hover:border-[var(--primary-blue)] hover:text-[var(--primary-blue)]"
                  title="Open command palette (⌘K)"
                  aria-label="Open command palette"
                >
                  <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                    <circle cx="5.5" cy="5.5" r="4" stroke="currentColor" strokeWidth="1.3" />
                    <path d="M9 9l2.5 2.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                  </svg>
                  <kbd className="font-mono">⌘K</kbd>
                </button>
                {board && (
                  <button
                    onClick={() => {
                      const data = {
                        board: activeBoard?.name,
                        exported_at: new Date().toISOString(),
                        columns: board.columns.map((col) => ({
                          title: col.title,
                          cards: col.cardIds.map((id) => {
                            const c = board.cards[id];
                            return { title: c.title, details: c.details, priority: c.priority, due_date: c.due_date, story_points: c.story_points, labels: c.labels.map((l) => l.name), checklist: c.checklist };
                          }),
                        })),
                      };
                      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = `${activeBoard?.name ?? "board"}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="flex items-center gap-1.5 rounded-full border border-[var(--stroke)] px-3 py-1.5 text-[10px] font-semibold text-[var(--gray-text)] transition-colors hover:border-[var(--primary-blue)] hover:text-[var(--primary-blue)]"
                    title="Export board as JSON"
                    aria-label="Export board"
                  >
                    <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                      <path d="M6 1v7M3 6l3 3 3-3M1 10h10" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    Export
                  </button>
                )}
              </div>
            </div>

            {/* Board stats */}
            {board && <BoardStats board={board} />}
          </header>

          {/* Sprint panel */}
          {board && (
            <div className="mb-4">
              <SprintPanel
                sprints={sprints}
                boardId={activeBoardId ?? undefined}
                onCreateSprint={handleCreateSprint}
                onUpdateSprint={handleUpdateSprint}
                onDeleteSprint={handleDeleteSprint}
              />
            </div>
          )}

          {/* Activity log */}
          {board && (
            <div className="mb-4">
              <ActivityLog
                boardId={activeBoardId ?? undefined}
                refreshKey={activityKey}
              />
            </div>
          )}

          {/* Filter bar */}
          {board && (
            <div className="mb-4">
              <FilterBar
                filters={filters}
                labels={boardLabels}
                sprints={sprints}
                totalCards={totalCards}
                visibleCards={visibleCards}
                onChange={setFilters}
                onOpenLabelManager={() => setShowLabelManager(true)}
              />
            </div>
          )}

          {error && (
            <div className="mb-4 flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3">
              <p className="text-sm text-red-600">{error}</p>
              <button
                onClick={() => setError(null)}
                className="text-sm text-red-400 hover:text-red-600"
              >
                Dismiss
              </button>
            </div>
          )}

          {boardLoading || !filteredBoard ? (
            <div className="flex flex-1 items-center justify-center">
              <p className="text-sm text-[var(--gray-text)]">Loading board...</p>
            </div>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={collisionDetection}
              onDragStart={handleDragStart}
              onDragOver={handleDragOver}
              onDragEnd={handleDragEnd}
            >
              <section
                className="grid gap-4"
                style={{
                  gridTemplateColumns: `repeat(${filteredBoard.columns.length}, minmax(220px, 1fr)) 48px`,
                }}
              >
                {filteredBoard.columns.map((column) => (
                  <KanbanColumn
                    key={column.id}
                    column={column}
                    cards={column.cardIds.map((cardId) => filteredBoard.cards[cardId]).filter(Boolean)}
                    onRename={handleRenameColumn}
                    onAddCard={handleAddCard}
                    onDeleteCard={handleDeleteCard}
                    onUpdateCard={handleUpdateCard}
                    onDeleteColumn={handleDeleteColumn}
                    onSetWipLimit={handleSetWipLimit}
                    onAssignLabel={handleAssignLabel}
                    onUnassignLabel={handleUnassignLabel}
                    boardLabels={boardLabels}
                    sprints={sprints}
                    onAssignSprint={handleAssignCardToSprint}
                    isOver={overColumnId === column.id}
                    canDelete={board!.columns.length > 1}
                  />
                ))}
                {/* Add column button */}
                <button
                  onClick={handleAddColumn}
                  className="flex h-12 w-12 flex-shrink-0 items-center justify-center self-start rounded-full border border-dashed border-[var(--stroke)] text-[var(--gray-text)] transition-colors hover:border-[var(--primary-blue)] hover:text-[var(--primary-blue)]"
                  aria-label="Add column"
                  title="Add column"
                >
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <path
                      d="M8 2v12M2 8h12"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              </section>
              <DragOverlay>
                {activeCardId && cardsById[activeCardId] ? (
                  <div className="w-[240px]">
                    <KanbanCardPreview card={cardsById[activeCardId]} />
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>
          )}
        </div>

        <AIChatWidget
          onBoardUpdate={handleBoardUpdate}
          boardId={activeBoardId ?? undefined}
        />
      </div>

      {showLabelManager && (
        <LabelManager
          labels={boardLabels}
          onCreateLabel={handleCreateLabel}
          onDeleteLabel={handleDeleteLabel}
          onClose={() => setShowLabelManager(false)}
        />
      )}

      {showUserSettings && (
        <UserSettings
          profile={profile}
          onClose={() => setShowUserSettings(false)}
          onUpdate={(updated) => setProfile(updated)}
        />
      )}

      {showShortcuts && (
        <KeyboardShortcutsModal onClose={() => setShowShortcuts(false)} />
      )}

      {showCommandPalette && (
        <CommandPalette
          board={board}
          boards={boards}
          activeBoardId={activeBoardId}
          onClose={() => setShowCommandPalette(false)}
          onSelectBoard={(id) => { handleSelectBoard(id); setShowCommandPalette(false); }}
          onCreateBoard={() => { setShowCommandPalette(false); }}
          onCreateCard={() => {
            setShowCommandPalette(false);
            // Focus the first column's add-card button
            setTimeout(() => {
              const btn = document.querySelector<HTMLButtonElement>("[data-testid^='column-'] button[aria-label^='Add a card']");
              btn?.click();
            }, 50);
          }}
          onCreateSprint={() => {
            setShowCommandPalette(false);
            setTimeout(() => {
              const btn = document.querySelector<HTMLButtonElement>("button[aria-label='Open command palette']");
              // scroll sprint panel into view
              document.querySelector<HTMLElement>("[data-sprint-panel]")?.scrollIntoView({ behavior: "smooth" });
            }, 50);
          }}
        />
      )}
    </div>
  );
};
