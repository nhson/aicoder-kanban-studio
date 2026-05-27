import { useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import clsx from "clsx";
import type { Card, ChecklistItem, Label, Priority, Sprint } from "@/lib/kanban";
import {
  addChecklistItem,
  updateChecklistItem,
  deleteChecklistItem,
  listComments,
  addComment,
  deleteComment,
  type ApiComment,
} from "@/lib/api";

const PRIORITY_CONFIG: Record<Priority, { label: string; cls: string; dot: string }> = {
  none:   { label: "—",      cls: "bg-gray-100 text-gray-400",        dot: "bg-gray-300" },
  low:    { label: "Low",    cls: "bg-sky-50 text-sky-600",            dot: "bg-sky-400" },
  medium: { label: "Med",    cls: "bg-amber-50 text-amber-600",        dot: "bg-amber-400" },
  high:   { label: "High",   cls: "bg-orange-50 text-orange-600",      dot: "bg-orange-500" },
  urgent: { label: "Urgent", cls: "bg-red-50 text-red-600",            dot: "bg-red-500" },
};

function isOverdue(due: string | null): boolean {
  if (!due) return false;
  return new Date(due) < new Date(new Date().toDateString());
}

function daysUntilDue(due: string | null): number | null {
  if (!due) return null;
  const today = new Date(new Date().toDateString());
  const dueDate = new Date(due);
  return Math.round((dueDate.getTime() - today.getTime()) / 86400000);
}

function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y.slice(2)}`;
}

function formatCommentDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

type KanbanCardProps = {
  card: Card;
  boardLabels?: Label[];
  sprints?: Sprint[];
  onDelete: (cardId: string) => void;
  onUpdate: (cardId: string, title: string, details: string, priority: Priority, dueDate: string | null, storyPoints: number | null, assignee: string | null) => void;
  onAssignLabel?: (cardId: string, labelId: number) => void;
  onUnassignLabel?: (cardId: string, labelId: number) => void;
  onAssignSprint?: (cardId: string, sprintId: number | null) => void;
};

export const KanbanCard = ({ card, boardLabels = [], sprints = [], onDelete, onUpdate, onAssignLabel, onUnassignLabel, onAssignSprint }: KanbanCardProps) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(card.title);
  const [editDetails, setEditDetails] = useState(card.details);
  const [editPriority, setEditPriority] = useState<Priority>(card.priority);
  const [editDueDate, setEditDueDate] = useState(card.due_date ?? "");
  const [editStoryPoints, setEditStoryPoints] = useState<string>(
    card.story_points != null ? String(card.story_points) : ""
  );
  const [editAssignee, setEditAssignee] = useState(card.assignee ?? "");
  const [checklist, setChecklist] = useState<ChecklistItem[]>(card.checklist ?? []);
  const [newItemText, setNewItemText] = useState("");
  const [comments, setComments] = useState<ApiComment[]>([]);
  const [commentsLoaded, setCommentsLoaded] = useState(false);
  const [newCommentText, setNewCommentText] = useState("");
  const [postingComment, setPostingComment] = useState(false);

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: card.id, disabled: isEditing });

  const style = { transform: CSS.Transform.toString(transform), transition };

  const startEdit = () => {
    setEditTitle(card.title);
    setEditDetails(card.details);
    setEditPriority(card.priority);
    setEditDueDate(card.due_date ?? "");
    setEditStoryPoints(card.story_points != null ? String(card.story_points) : "");
    setEditAssignee(card.assignee ?? "");
    setChecklist(card.checklist ?? []);
    setNewItemText("");
    setNewCommentText("");
    setIsEditing(true);
    // Lazy-load comments when modal opens
    if (!commentsLoaded) {
      listComments(card.id)
        .then((cs) => { setComments(cs); setCommentsLoaded(true); })
        .catch(() => {});
    }
  };

  const handleAddComment = async () => {
    const text = newCommentText.trim();
    if (!text) return;
    setPostingComment(true);
    try {
      const c = await addComment(card.id, text);
      setComments((prev) => [...prev, c]);
      setNewCommentText("");
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: number) => {
    setComments((prev) => prev.filter((c) => c.id !== commentId));
    try {
      await deleteComment(card.id, commentId);
    } catch {
      // silently ignore
    }
  };

  const handleAddChecklistItem = async () => {
    const text = newItemText.trim();
    if (!text) return;
    try {
      const item = await addChecklistItem(card.id, text);
      setChecklist((prev) => [...prev, item]);
      setNewItemText("");
    } catch {
      // silently fail — user stays in edit mode
    }
  };

  const handleToggleChecklistItem = async (item: ChecklistItem) => {
    const updated = { ...item, done: !item.done };
    setChecklist((prev) => prev.map((i) => (i.id === item.id ? updated : i)));
    try {
      await updateChecklistItem(card.id, item.id, { done: !item.done });
    } catch {
      setChecklist((prev) => prev.map((i) => (i.id === item.id ? item : i)));
    }
  };

  const handleDeleteChecklistItem = async (itemId: number) => {
    setChecklist((prev) => prev.filter((i) => i.id !== itemId));
    try {
      await deleteChecklistItem(card.id, itemId);
    } catch {
      // optimistic delete — if it fails the user can re-open
    }
  };

  const saveEdit = () => {
    const sp = editStoryPoints ? parseInt(editStoryPoints, 10) : null;
    onUpdate(
      card.id,
      editTitle.trim() || card.title,
      editDetails.trim(),
      editPriority,
      editDueDate || null,
      isNaN(sp as number) ? null : sp,
      editAssignee.trim() || null,
    );
    setIsEditing(false);
  };

  const p = PRIORITY_CONFIG[card.priority] ?? PRIORITY_CONFIG.none;
  const overdue = isOverdue(card.due_date);
  const daysLeft = daysUntilDue(card.due_date);
  const dueSoon = !overdue && daysLeft !== null && daysLeft >= 0 && daysLeft <= 3;

  return (
    <>
      <article
        ref={setNodeRef}
        style={style}
        className={clsx(
          "rounded-2xl border bg-white px-4 py-3 shadow-[0_2px_12px_rgba(3,33,71,0.07)]",
          "transition-all duration-150 cursor-grab active:cursor-grabbing",
          isDragging && "opacity-60 shadow-[0_8px_24px_rgba(3,33,71,0.14)] scale-[1.02]",
          overdue && "border-red-300 bg-red-50/30",
          !overdue && dueSoon && "border-amber-300",
          !overdue && !dueSoon && card.priority === "urgent" && "border-red-200",
          !overdue && !dueSoon && card.priority === "high" && "border-orange-200",
          !overdue && !dueSoon && card.priority !== "urgent" && card.priority !== "high" && "border-transparent"
        )}
        {...attributes}
        {...listeners}
        data-testid={`card-${card.id}`}
      >
        {/* Priority + story points row */}
        <div className="mb-2 flex items-center justify-between gap-2">
          {card.priority !== "none" ? (
            <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${p.cls}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${p.dot}`} />
              {p.label}
            </span>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            {card.story_points != null && (
              <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 text-[10px] font-bold text-[var(--primary-blue)]">
                {card.story_points} SP
              </span>
            )}
            {card.checklist.length > 0 && (
              <span className={clsx(
                "flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold",
                card.checklist.every((i) => i.done)
                  ? "bg-emerald-50 text-emerald-600"
                  : "bg-[var(--surface)] text-[var(--gray-text)]"
              )}>
                <svg width="9" height="9" viewBox="0 0 10 10" fill="none">
                  <path d="M1.5 5L4 7.5L8.5 2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {card.checklist.filter((i) => i.done).length}/{card.checklist.length}
              </span>
            )}
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); startEdit(); }}
              className="rounded-full p-1 text-[var(--gray-text)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--navy-dark)]"
              aria-label={`Edit ${card.title}`}
            >
              <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                <path d="M8.5 1.5l2 2-6 6H2.5v-2l6-6z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
              </svg>
            </button>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); onDelete(card.id); }}
              className="rounded-full p-1 text-[var(--gray-text)] transition-colors hover:bg-red-50 hover:text-red-500"
              aria-label={`Delete ${card.title}`}
            >
              <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                <path d="M2 3h8M5 3V2h2v1M3 3l.5 7h5L9 3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
        </div>

        <h4 className="font-display text-sm font-semibold leading-snug text-[var(--navy-dark)]">
          {card.title}
        </h4>

        {card.details && (
          <p className="mt-1 text-xs leading-5 text-[var(--gray-text)] line-clamp-2">
            {card.details}
          </p>
        )}

        {/* Label chips */}
        {card.labels.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {card.labels.map((l) => (
              <span
                key={l.id}
                className="rounded-full px-2 py-0.5 text-[10px] font-semibold text-white"
                style={{ backgroundColor: l.color }}
              >
                {l.name}
              </span>
            ))}
          </div>
        )}

        {/* Sprint badge */}
        {card.sprint_id != null && sprints.length > 0 && (() => {
          const s = sprints.find((sp) => sp.id === card.sprint_id);
          return s ? (
            <div className="mt-1.5">
              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[9px] font-bold text-blue-600">
                ⚡ {s.name}
              </span>
            </div>
          ) : null;
        })()}

        {/* Assignee + due date footer */}
        <div className="mt-2 flex items-center justify-between gap-2">
          {card.assignee ? (
            <div className="flex items-center gap-1.5">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--primary-blue)]/15 text-[9px] font-bold text-[var(--primary-blue)]">
                {card.assignee[0].toUpperCase()}
              </span>
              <span className="text-[10px] font-semibold text-[var(--gray-text)]">{card.assignee}</span>
            </div>
          ) : <span />}

          {card.due_date && (
            <p className={clsx(
              "text-[10px] font-semibold",
              overdue ? "text-red-500" : dueSoon ? "text-amber-600" : "text-[var(--gray-text)]"
            )}>
              {overdue ? "⚠ " : dueSoon ? "⏰ " : ""}
              {overdue ? "Overdue · " : dueSoon ? (daysLeft === 0 ? "Today · " : `${daysLeft}d · `) : "Due "}
              {formatDate(card.due_date)}
            </p>
          )}
        </div>
      </article>

      {/* Edit modal */}
      {isEditing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm"
          onPointerDown={() => setIsEditing(false)}
        >
          <div
            className="mx-4 w-full max-w-md rounded-[24px] border border-[var(--stroke)] bg-white p-6 shadow-[var(--shadow)]"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-lg font-semibold text-[var(--navy-dark)]">Edit Card</h3>

            <div className="mt-4 flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--gray-text)]">Title</label>
                <input
                  autoFocus
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="rounded-xl border border-[var(--stroke)] px-3 py-2 text-sm font-semibold text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
                  aria-label="Card title"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--gray-text)]">Details</label>
                <textarea
                  value={editDetails}
                  onChange={(e) => setEditDetails(e.target.value)}
                  rows={4}
                  className="resize-none rounded-xl border border-[var(--stroke)] px-3 py-2 text-sm leading-6 text-[var(--gray-text)] outline-none focus:border-[var(--primary-blue)]"
                  aria-label="Card details"
                />
              </div>

              {/* Assignee */}
              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--gray-text)]">Assignee</label>
                <input
                  type="text"
                  placeholder="Username or name..."
                  value={editAssignee}
                  onChange={(e) => setEditAssignee(e.target.value)}
                  className="rounded-xl border border-[var(--stroke)] px-3 py-2 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
                  aria-label="Card assignee"
                />
              </div>

              {/* Sprint assignment */}
              {sprints.length > 0 && (
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--gray-text)]">Sprint</label>
                  <select
                    value={card.sprint_id ?? ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      onAssignSprint?.(card.id, val ? Number(val) : null);
                    }}
                    className="rounded-xl border border-[var(--stroke)] px-3 py-2 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
                    aria-label="Sprint"
                  >
                    <option value="">— No sprint —</option>
                    {sprints.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--gray-text)]">Priority</label>
                  <select
                    value={editPriority}
                    onChange={(e) => setEditPriority(e.target.value as Priority)}
                    className="rounded-xl border border-[var(--stroke)] px-3 py-2 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
                    aria-label="Card priority"
                  >
                    <option value="none">None</option>
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--gray-text)]">Due Date</label>
                  <input
                    type="date"
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                    className="rounded-xl border border-[var(--stroke)] px-3 py-2 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
                    aria-label="Card due date"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--gray-text)]">Story Pts</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    placeholder="—"
                    value={editStoryPoints}
                    onChange={(e) => setEditStoryPoints(e.target.value)}
                    className="rounded-xl border border-[var(--stroke)] px-3 py-2 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
                    aria-label="Story points"
                  />
                </div>
              </div>

              {/* Label assignment */}
              {boardLabels.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--gray-text)]">Labels</label>
                  <div className="flex flex-wrap gap-2">
                    {boardLabels.map((l) => {
                      const assigned = card.labels.some((cl) => cl.id === l.id);
                      return (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => assigned ? onUnassignLabel?.(card.id, l.id) : onAssignLabel?.(card.id, l.id)}
                          className={clsx(
                            "rounded-full px-3 py-1 text-xs font-semibold transition-all",
                            assigned ? "text-white opacity-100" : "opacity-50 hover:opacity-80"
                          )}
                          style={{ backgroundColor: l.color, color: assigned ? "white" : l.color, border: `2px solid ${l.color}` }}
                        >
                          {assigned ? "✓ " : ""}{l.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Checklist */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--gray-text)]">
                  Checklist
                  {checklist.length > 0 && (
                    <span className="ml-2 normal-case font-normal">
                      {checklist.filter((i) => i.done).length}/{checklist.length}
                    </span>
                  )}
                </label>

                {/* Progress bar */}
                {checklist.length > 0 && (
                  <div className="h-1 w-full rounded-full bg-[var(--surface)]">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                      style={{ width: `${Math.round((checklist.filter((i) => i.done).length / checklist.length) * 100)}%` }}
                    />
                  </div>
                )}

                {/* Existing items */}
                <ul className="flex flex-col gap-1">
                  {checklist.map((item) => (
                    <li key={item.id} className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-[var(--surface)]">
                      <input
                        type="checkbox"
                        checked={item.done}
                        onChange={() => handleToggleChecklistItem(item)}
                        className="accent-[var(--primary-blue)] flex-shrink-0"
                        aria-label={`Toggle: ${item.text}`}
                      />
                      <span className={clsx("flex-1 text-sm", item.done && "line-through text-[var(--gray-text)]")}>
                        {item.text}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteChecklistItem(item.id)}
                        className="flex-shrink-0 rounded-full p-0.5 text-[var(--gray-text)] hover:text-red-500"
                        aria-label={`Delete checklist item: ${item.text}`}
                      >
                        <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
                          <path d="M9 3L3 9M3 3l6 6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                        </svg>
                      </button>
                    </li>
                  ))}
                </ul>

                {/* Add new item */}
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Add item..."
                    value={newItemText}
                    onChange={(e) => setNewItemText(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAddChecklistItem(); } }}
                    className="flex-1 rounded-xl border border-[var(--stroke)] px-3 py-1.5 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
                    aria-label="New checklist item"
                  />
                  <button
                    type="button"
                    onClick={handleAddChecklistItem}
                    disabled={!newItemText.trim()}
                    className="rounded-xl border border-[var(--stroke)] px-3 py-1.5 text-xs font-semibold text-[var(--gray-text)] transition hover:border-[var(--primary-blue)] hover:text-[var(--primary-blue)] disabled:opacity-40"
                  >
                    Add
                  </button>
                </div>
              </div>

              {/* Comments */}
              <div className="flex flex-col gap-2">
                <label className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--gray-text)]">
                  Comments
                  {comments.length > 0 && <span className="ml-2 normal-case font-normal">{comments.length}</span>}
                </label>

                {/* Comment list */}
                {comments.length > 0 && (
                  <ul className="flex max-h-36 flex-col gap-2 overflow-y-auto">
                    {comments.map((c) => (
                      <li key={c.id} className="rounded-xl bg-[var(--surface)] px-3 py-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--primary-blue)] text-[9px] font-bold text-white">
                              {c.author[0].toUpperCase()}
                            </span>
                            <span className="text-[10px] font-semibold text-[var(--navy-dark)]">{c.author}</span>
                            <span className="text-[9px] text-[var(--gray-text)]">{formatCommentDate(c.created_at)}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteComment(c.id)}
                            className="flex-shrink-0 rounded-full p-0.5 text-[var(--gray-text)] hover:text-red-500"
                            aria-label={`Delete comment by ${c.author}`}
                          >
                            <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
                              <path d="M9 3L3 9M3 3l6 6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                            </svg>
                          </button>
                        </div>
                        <p className="mt-1 text-xs leading-5 text-[var(--gray-text)]">{c.text}</p>
                      </li>
                    ))}
                  </ul>
                )}

                {/* Add comment */}
                <div className="flex gap-2">
                  <textarea
                    placeholder="Add a comment..."
                    value={newCommentText}
                    onChange={(e) => setNewCommentText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleAddComment();
                      }
                    }}
                    rows={2}
                    className="flex-1 resize-none rounded-xl border border-[var(--stroke)] px-3 py-1.5 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
                    aria-label="New comment"
                  />
                  <button
                    type="button"
                    onClick={handleAddComment}
                    disabled={postingComment || !newCommentText.trim()}
                    className="self-end rounded-xl border border-[var(--stroke)] px-3 py-1.5 text-xs font-semibold text-[var(--gray-text)] transition hover:border-[var(--primary-blue)] hover:text-[var(--primary-blue)] disabled:opacity-40"
                  >
                    Post
                  </button>
                </div>
              </div>

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={saveEdit}
                  className="flex-1 rounded-xl bg-[var(--primary-blue)] px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="flex-1 rounded-xl border border-[var(--stroke)] px-4 py-2.5 text-sm font-semibold text-[var(--gray-text)] transition hover:border-[var(--navy-dark)]"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
