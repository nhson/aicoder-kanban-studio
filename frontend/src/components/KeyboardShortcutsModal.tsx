"use client";

import { useEffect } from "react";

interface Props {
  onClose: () => void;
}

const SHORTCUTS = [
  { keys: ["⌘", "K"], label: "Open command palette" },
  { keys: ["↑", "↓"], label: "Navigate command palette" },
  { keys: ["↵"], label: "Select command palette item" },
  { keys: ["Esc"], label: "Close palette / modal" },
  { keys: ["?"], label: "Open keyboard shortcuts" },
];

export const KeyboardShortcutsModal = ({ onClose }: Props) => {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm"
      onPointerDown={onClose}
    >
      <div
        className="w-full max-w-sm mx-4 rounded-2xl border border-[var(--stroke)] bg-white shadow-2xl overflow-hidden"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--stroke)] px-5 py-3">
          <p className="text-sm font-semibold text-[var(--navy-dark)]">Keyboard Shortcuts</p>
          <button
            onClick={onClose}
            className="rounded-full p-1 text-[var(--gray-text)] hover:text-[var(--navy-dark)]"
            aria-label="Close shortcuts"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <ul className="py-2">
          {SHORTCUTS.map((s) => (
            <li
              key={s.label}
              className="flex items-center justify-between px-5 py-2.5"
            >
              <span className="text-sm text-[var(--navy-dark)]">{s.label}</span>
              <span className="flex items-center gap-1">
                {s.keys.map((k) => (
                  <kbd
                    key={k}
                    className="rounded border border-[var(--stroke)] bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-mono text-[var(--gray-text)]"
                  >
                    {k}
                  </kbd>
                ))}
              </span>
            </li>
          ))}
        </ul>
        <div className="border-t border-[var(--stroke)] bg-[var(--surface)] px-5 py-2.5">
          <p className="text-[10px] text-[var(--gray-text)]">Press <kbd className="rounded border border-[var(--stroke)] bg-white px-1 py-0.5 font-mono text-[9px]">?</kbd> anywhere to toggle this panel</p>
        </div>
      </div>
    </div>
  );
};
