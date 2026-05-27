"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import type { ApiBoardSummary } from "@/lib/api";
import { useTheme } from "@/lib/useTheme";

interface Props {
  boards: ApiBoardSummary[];
  activeBoardId: number | null;
  onSelectBoard: (id: number) => void;
  onCreateBoard: (name: string) => Promise<void>;
  onRenameBoard: (id: number, name: string) => Promise<void>;
  onDeleteBoard: (id: number) => Promise<void>;
  username: string;
  displayName?: string | null;
  onLogout: () => void;
  onOpenSettings: () => void;
}

export const BoardSidebar = ({
  boards,
  activeBoardId,
  onSelectBoard,
  onCreateBoard,
  onRenameBoard,
  onDeleteBoard,
  username,
  displayName,
  onLogout,
  onOpenSettings,
}: Props) => {
  const [newBoardName, setNewBoardName] = useState("");
  const [creating, setCreating] = useState(false);
  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const renameRef = useRef<HTMLInputElement>(null);
  const createRef = useRef<HTMLInputElement>(null);
  const [theme, toggleTheme] = useTheme();

  useEffect(() => {
    if (creating && createRef.current) createRef.current.focus();
  }, [creating]);

  useEffect(() => {
    if (renamingId !== null && renameRef.current) renameRef.current.focus();
  }, [renamingId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newBoardName.trim();
    if (!name) return;
    await onCreateBoard(name);
    setNewBoardName("");
    setCreating(false);
  };

  const startRename = (board: ApiBoardSummary) => {
    setRenamingId(board.id);
    setRenameValue(board.name);
  };

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (renamingId === null) return;
    const name = renameValue.trim();
    if (name) await onRenameBoard(renamingId, name);
    setRenamingId(null);
  };

  return (
    <aside className="flex h-screen w-64 flex-shrink-0 flex-col border-r border-[var(--stroke)] bg-white">
      {/* Logo / App name */}
      <div className="border-b border-[var(--stroke)] px-5 py-5">
        <p className="text-[10px] font-semibold uppercase tracking-[0.35em] text-[var(--gray-text)]">
          Agile PM
        </p>
        <h1 className="mt-1 font-display text-xl font-semibold text-[var(--navy-dark)]">
          Kanban Studio
        </h1>
      </div>

      {/* Boards list */}
      <div className="flex-1 overflow-y-auto py-3">
        <div className="mb-1 flex items-center justify-between px-5 py-2">
          <span className="text-[10px] font-semibold uppercase tracking-[0.3em] text-[var(--gray-text)]">
            My Boards
          </span>
          <button
            onClick={() => setCreating(true)}
            className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--gray-text)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--navy-dark)]"
            aria-label="Create new board"
            title="New board"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M7 1v12M1 7h12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {/* New board form */}
        {creating && (
          <form onSubmit={handleCreate} className="px-3 pb-2">
            <input
              ref={createRef}
              value={newBoardName}
              onChange={(e) => setNewBoardName(e.target.value)}
              placeholder="Board name..."
              className="w-full rounded-xl border border-[var(--primary-blue)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--navy-dark)] outline-none"
            />
            <div className="mt-2 flex gap-2">
              <button
                type="submit"
                className="flex-1 rounded-lg bg-[var(--primary-blue)] py-1.5 text-xs font-semibold text-white"
              >
                Create
              </button>
              <button
                type="button"
                onClick={() => { setCreating(false); setNewBoardName(""); }}
                className="flex-1 rounded-lg border border-[var(--stroke)] py-1.5 text-xs font-semibold text-[var(--gray-text)]"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Board items */}
        <ul className="flex flex-col gap-0.5 px-2">
          {boards.map((board) => (
            <li key={board.id}>
              {renamingId === board.id ? (
                <form onSubmit={handleRename} className="px-1 py-1">
                  <input
                    ref={renameRef}
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onBlur={handleRename}
                    className="w-full rounded-lg border border-[var(--primary-blue)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--navy-dark)] outline-none"
                  />
                </form>
              ) : (
                <div
                  className={clsx(
                    "group flex cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 transition-colors",
                    activeBoardId === board.id
                      ? "bg-[var(--navy-dark)] text-white"
                      : "text-[var(--navy-dark)] hover:bg-[var(--surface)]"
                  )}
                  onClick={() => onSelectBoard(board.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === "Enter" && onSelectBoard(board.id)}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{board.name}</p>
                    <p
                      className={clsx(
                        "text-[10px] font-medium",
                        activeBoardId === board.id ? "text-white/60" : "text-[var(--gray-text)]"
                      )}
                    >
                      {board.card_count} {board.card_count === 1 ? "card" : "cards"}
                    </p>
                  </div>
                  <div className="ml-2 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                    <button
                      onClick={(e) => { e.stopPropagation(); startRename(board); }}
                      className={clsx(
                        "rounded-full p-1 transition-colors",
                        activeBoardId === board.id
                          ? "hover:bg-white/20"
                          : "hover:bg-[var(--stroke)]"
                      )}
                      aria-label={`Rename ${board.name}`}
                    >
                      <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                        <path d="M8.5 1.5l2 2-6 6H2.5v-2l6-6z" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" />
                      </svg>
                    </button>
                    {boards.length > 1 && (
                      <button
                        onClick={(e) => { e.stopPropagation(); setDeletingId(board.id); }}
                        className={clsx(
                          "rounded-full p-1 transition-colors",
                          activeBoardId === board.id
                            ? "hover:bg-white/20 text-white/80"
                            : "hover:bg-red-50 text-[var(--gray-text)] hover:text-red-500"
                        )}
                        aria-label={`Delete ${board.name}`}
                      >
                        <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                          <path d="M2 3h8M5 3V2h2v1M3 3l.5 7h5L9 3" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>

      {/* User info */}
      <div className="border-t border-[var(--stroke)] px-4 py-4">
        <div className="flex items-center gap-3">
          <button
            onClick={onOpenSettings}
            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-[var(--secondary-purple)] text-xs font-bold text-white hover:opacity-80 transition-opacity"
            aria-label="Account settings"
            title="Account settings"
          >
            {(displayName || username).charAt(0).toUpperCase()}
          </button>
          <div className="min-w-0 flex-1">
            <button
              onClick={onOpenSettings}
              className="block truncate text-sm font-semibold text-[var(--navy-dark)] hover:underline"
              aria-label="Open account settings"
            >
              {displayName || username}
            </button>
            <button
              onClick={onLogout}
              className="text-[10px] font-medium text-[var(--gray-text)] transition-colors hover:text-[var(--navy-dark)]"
            >
              Sign out
            </button>
          </div>
          <button
            onClick={toggleTheme}
            className="rounded-full p-1 text-[var(--gray-text)] hover:text-[var(--navy-dark)] flex-shrink-0"
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Light mode" : "Dark mode"}
          >
            {theme === "dark" ? (
              <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
                <circle cx="7" cy="7" r="3" stroke="currentColor" strokeWidth="1.3" />
                <path d="M7 1v1.5M7 11.5V13M1 7h1.5M11.5 7H13M2.8 2.8l1 1M10.2 10.2l1 1M2.8 11.2l1-1M10.2 3.8l1-1" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
              </svg>
            ) : (
              <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
                <path d="M11.5 9.5A6 6 0 014.5 2.5a5.5 5.5 0 107 7z" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
          </button>
          <button
            onClick={onOpenSettings}
            className="rounded-full p-1 text-[var(--gray-text)] hover:text-[var(--navy-dark)] flex-shrink-0"
            aria-label="Settings"
            title="Account settings"
          >
            <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
              <circle cx="7" cy="7" r="2" stroke="currentColor" strokeWidth="1.3" />
              <path d="M7 1v1M7 12v1M1 7h1M12 7h1M2.8 2.8l.7.7M10.5 10.5l.7.7M2.8 11.2l.7-.7M10.5 3.5l.7-.7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>

      {/* Delete confirmation modal */}
      {deletingId !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm">
          <div className="mx-4 w-full max-w-sm rounded-[24px] border border-[var(--stroke)] bg-white p-6 shadow-[var(--shadow)]">
            <h3 className="font-display text-lg font-semibold text-[var(--navy-dark)]">
              Delete board?
            </h3>
            <p className="mt-2 text-sm text-[var(--gray-text)]">
              This will permanently delete the board and all its cards. This action cannot be undone.
            </p>
            <div className="mt-6 flex gap-3">
              <button
                onClick={async () => {
                  await onDeleteBoard(deletingId);
                  setDeletingId(null);
                }}
                className="flex-1 rounded-xl bg-red-500 px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90"
              >
                Delete
              </button>
              <button
                onClick={() => setDeletingId(null)}
                className="flex-1 rounded-xl border border-[var(--stroke)] px-4 py-2.5 text-sm font-semibold text-[var(--gray-text)] hover:border-[var(--navy-dark)]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
