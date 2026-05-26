import type { Card } from "@/lib/kanban";

const PRIORITY_DOT: Record<string, string> = {
  none: "bg-gray-300", low: "bg-sky-400", medium: "bg-amber-400", high: "bg-orange-500", urgent: "bg-red-500",
};

type KanbanCardPreviewProps = {
  card: Card;
};

export const KanbanCardPreview = ({ card }: KanbanCardPreviewProps) => (
  <article className="rounded-2xl border border-transparent bg-white px-4 py-3 shadow-[0_18px_32px_rgba(3,33,71,0.2)] opacity-95">
    <div className="mb-2 flex items-center gap-2">
      <span className={`h-2 w-2 rounded-full ${PRIORITY_DOT[card.priority] ?? "bg-gray-300"}`} />
      {card.story_points != null && (
        <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 text-[10px] font-bold text-[var(--primary-blue)]">
          {card.story_points} SP
        </span>
      )}
    </div>
    <h4 className="font-display text-sm font-semibold text-[var(--navy-dark)]">{card.title}</h4>
    {card.details && (
      <p className="mt-1 text-xs leading-5 text-[var(--gray-text)] line-clamp-2">{card.details}</p>
    )}
  </article>
);
