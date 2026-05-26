"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { sendChat, type ChatMessage } from "@/lib/api";

type Props = {
  onBoardUpdate: () => void;
  boardId?: number;
};

export const AIChatWidget = ({ onBoardUpdate, boardId }: Props) => {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = bottomRef.current;
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages]);

  const send = async () => {
    const text = input.trim();
    if (!text || loading) return;

    const userMsg: ChatMessage = { role: "user", content: text };
    const history = messages;
    const next = [...messages, userMsg];
    setMessages(next);
    setInput("");
    setLoading(true);

    try {
      const res = await sendChat(text, history, boardId);
      setMessages([...next, { role: "assistant", content: res.reply }]);
      if (res.board_updated) {
        onBoardUpdate();
      }
    } catch {
      setMessages([
        ...next,
        { role: "assistant", content: "Something went wrong. Please try again." },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  return (
    <>
      {/* Panel — always mounted to preserve conversation history */}
      <div
        className={clsx(
          "fixed bottom-20 right-6 z-50 flex flex-col overflow-hidden rounded-[32px] border border-[var(--stroke)] bg-white/95 shadow-[0_8px_40px_rgba(0,0,0,0.14)] backdrop-blur transition-all duration-200",
          open
            ? "scale-100 opacity-100 pointer-events-auto"
            : "scale-95 opacity-0 pointer-events-none"
        )}
        style={{ width: "380px", height: "520px" }}
      >
        <div className="flex flex-shrink-0 items-center justify-between border-b border-[var(--stroke)] px-6 py-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.35em] text-[var(--gray-text)]">
              AI Assistant
            </p>
            <h2 className="mt-1 font-display text-lg font-semibold text-[var(--navy-dark)]">
              Board Chat
            </h2>
          </div>
          <button
            onClick={() => setOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--gray-text)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--navy-dark)]"
            aria-label="Close chat"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M12 4L4 12M4 4L12 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {messages.length === 0 && !loading && (
            <p className="mt-8 text-center text-xs leading-6 text-[var(--gray-text)]">
              Ask me to create, move, update, or delete cards on your board.
            </p>
          )}
          <div className="flex flex-col gap-3">
            {messages.map((msg, i) => (
              <div
                key={i}
                className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-6 ${
                    msg.role === "user"
                      ? "bg-[var(--primary-blue)] text-white"
                      : "border border-[var(--stroke)] bg-[var(--surface-strong)] text-[var(--navy-dark)]"
                  }`}
                >
                  {msg.content}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex justify-start">
                <div className="rounded-2xl border border-[var(--stroke)] bg-[var(--surface-strong)] px-4 py-3 text-sm text-[var(--gray-text)]">
                  Thinking...
                </div>
              </div>
            )}
          </div>
          <div ref={bottomRef} />
        </div>

        <div className="flex-shrink-0 border-t border-[var(--stroke)] p-4">
          <div className="flex gap-2">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask the AI..."
              rows={2}
              disabled={loading}
              className="flex-1 resize-none rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3 py-2 text-sm leading-6 text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] disabled:opacity-50"
              aria-label="Chat input"
            />
            <button
              onClick={send}
              disabled={loading || !input.trim()}
              className="self-end rounded-xl bg-[var(--accent-yellow)] px-4 py-2 text-xs font-semibold text-[var(--navy-dark)] transition hover:opacity-90 disabled:opacity-40"
              aria-label="Send message"
            >
              Send
            </button>
          </div>
        </div>
      </div>

      {/* FAB */}
      <button
        onClick={() => setOpen((o) => !o)}
        className={clsx(
          "fixed bottom-6 right-6 z-50 flex h-14 w-14 items-center justify-center rounded-full shadow-lg transition-all duration-200 hover:scale-105",
          open ? "bg-[var(--navy-dark)]" : "bg-[var(--accent-yellow)]"
        )}
        aria-label={open ? "Close AI chat" : "Open AI chat"}
      >
        {open ? (
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
            <path d="M15 5L5 15M5 5L15 15" stroke="white" strokeWidth="2" strokeLinecap="round" />
          </svg>
        ) : (
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
            <path
              d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </button>
    </>
  );
};
