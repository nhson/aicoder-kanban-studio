import type { BoardData } from "@/lib/kanban";

export class ApiError extends Error {
  constructor(public status: number) {
    super(String(status));
  }
}

export type Priority = "none" | "low" | "medium" | "high" | "urgent";

export interface ApiChecklistItem {
  id: number;
  text: string;
  done: boolean;
  position: number;
}

export interface ApiCard {
  id: number;
  title: string;
  details: string;
  position: number;
  priority: Priority;
  due_date: string | null;
  story_points: number | null;
  assignee: string | null;
  sprint_id: number | null;
  labels: ApiLabel[];
  checklist: ApiChecklistItem[];
}

export interface ApiSprint {
  id: number;
  name: string;
  goal: string;
  start_date: string | null;
  end_date: string | null;
  status: "planned" | "active" | "completed";
  total_points: number;
  completed_points: number;
  total_cards: number;
  completed_cards: number;
}

export interface ApiColumn {
  id: number;
  title: string;
  position: number;
  wip_limit: number | null;
  cards: ApiCard[];
}

export interface ApiLabel {
  id: number;
  name: string;
  color: string;
}

export interface ApiBoard {
  columns: ApiColumn[];
  labels: ApiLabel[];
}

export interface ApiBoardSummary {
  id: number;
  name: string;
  card_count: number;
}

// Prefix column/card IDs so dnd-kit never sees a column id === card id
export function apiBoardToState(api: ApiBoard): BoardData {
  const cards: BoardData["cards"] = {};
  const columns = api.columns.map((col) => {
    const sorted = [...col.cards].sort((a, b) => a.position - b.position);
    sorted.forEach((c) => {
      const id = `card-${c.id}`;
      cards[id] = {
        id,
        title: c.title,
        details: c.details,
        priority: c.priority,
        due_date: c.due_date,
        story_points: c.story_points,
        assignee: c.assignee ?? null,
        sprint_id: c.sprint_id ?? null,
        labels: c.labels ?? [],
        checklist: c.checklist ?? [],
      };
    });
    return {
      id: `col-${col.id}`,
      title: col.title,
      cardIds: sorted.map((c) => `card-${c.id}`),
      wip_limit: col.wip_limit ?? null,
    };
  });
  return { columns, cards };
}

async function apiFetch(path: string, options?: RequestInit): Promise<Response> {
  const res = await fetch(path, options);
  if (!res.ok) throw new ApiError(res.status);
  return res;
}

// --- Auth ---

export async function register(username: string, password: string): Promise<void> {
  await apiFetch("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
}

// --- Boards ---

export async function listBoards(): Promise<ApiBoardSummary[]> {
  return (await apiFetch("/api/boards")).json();
}

export async function createBoard(name: string): Promise<ApiBoardSummary> {
  return (
    await apiFetch("/api/boards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    })
  ).json();
}

export async function renameBoard(boardId: number, name: string): Promise<void> {
  await apiFetch(`/api/boards/${boardId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
}

export async function deleteBoard(boardId: number): Promise<void> {
  await apiFetch(`/api/boards/${boardId}`, { method: "DELETE" });
}

// --- Board data ---

export async function getBoard(boardId?: number): Promise<ApiBoard> {
  const url = boardId ? `/api/board?board_id=${boardId}` : "/api/board";
  return (await apiFetch(url)).json();
}

const colNum = (columnId: string) => columnId.replace(/^col-/, "");
const cardNum = (cardId: string) => cardId.replace(/^card-/, "");

export async function renameColumn(columnId: string, title: string): Promise<void> {
  await apiFetch(`/api/board/columns/${colNum(columnId)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title }),
  });
}

export async function createCard(
  columnId: string,
  title: string,
  details: string,
  priority: Priority = "none",
  dueDate: string | null = null,
  storyPoints: number | null = null,
  assignee: string | null = null
): Promise<ApiCard> {
  return (
    await apiFetch("/api/board/cards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        column_id: Number(colNum(columnId)),
        title,
        details,
        priority,
        due_date: dueDate,
        story_points: storyPoints,
        assignee,
      }),
    })
  ).json();
}

export async function updateCard(
  cardId: string,
  title: string,
  details: string,
  priority: Priority = "none",
  dueDate: string | null = null,
  storyPoints: number | null = null,
  assignee: string | null = null
): Promise<void> {
  await apiFetch(`/api/board/cards/${cardNum(cardId)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, details, priority, due_date: dueDate, story_points: storyPoints, assignee }),
  });
}

export async function setWipLimit(columnId: string, wipLimit: number | null): Promise<void> {
  await apiFetch(`/api/board/columns/${colNum(columnId)}/wip_limit`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ wip_limit: wipLimit }),
  });
}

export async function addColumn(title: string, boardId?: number): Promise<ApiColumn> {
  const url = boardId ? `/api/board/columns?board_id=${boardId}` : "/api/board/columns";
  return (
    await apiFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    })
  ).json();
}

export async function deleteColumn(columnId: string): Promise<void> {
  await apiFetch(`/api/board/columns/${colNum(columnId)}`, { method: "DELETE" });
}

export async function deleteCard(cardId: string): Promise<void> {
  await apiFetch(`/api/board/cards/${cardNum(cardId)}`, { method: "DELETE" });
}

export async function moveCard(
  cardId: string,
  columnId: string,
  position: number
): Promise<void> {
  await apiFetch(`/api/board/cards/${cardNum(cardId)}/move`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ column_id: Number(colNum(columnId)), position }),
  });
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ChatResponse {
  reply: string;
  board_updated: boolean;
}

export async function sendChat(
  message: string,
  history: ChatMessage[],
  boardId?: number
): Promise<ChatResponse> {
  return (
    await apiFetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, history, board_id: boardId ?? null }),
    })
  ).json();
}

// --- Labels ---

export async function listLabels(boardId?: number): Promise<ApiLabel[]> {
  const url = boardId ? `/api/labels?board_id=${boardId}` : "/api/labels";
  return (await apiFetch(url)).json();
}

export async function createLabel(name: string, color: string, boardId?: number): Promise<ApiLabel> {
  const url = boardId ? `/api/labels?board_id=${boardId}` : "/api/labels";
  return (
    await apiFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, color }),
    })
  ).json();
}

export async function updateLabel(labelId: number, name: string, color: string): Promise<ApiLabel> {
  return (
    await apiFetch(`/api/labels/${labelId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, color }),
    })
  ).json();
}

export async function deleteLabel(labelId: number): Promise<void> {
  await apiFetch(`/api/labels/${labelId}`, { method: "DELETE" });
}

export async function assignLabel(cardId: string, labelId: number): Promise<void> {
  await apiFetch(`/api/labels/cards/${cardNum(cardId)}/assign`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ label_id: labelId }),
  });
}

export async function unassignLabel(cardId: string, labelId: number): Promise<void> {
  await apiFetch(`/api/labels/cards/${cardNum(cardId)}/assign/${labelId}`, { method: "DELETE" });
}

// --- Checklist ---

export async function listChecklist(cardId: string): Promise<ApiChecklistItem[]> {
  return (await apiFetch(`/api/board/cards/${cardNum(cardId)}/checklist`)).json();
}

export async function addChecklistItem(cardId: string, text: string): Promise<ApiChecklistItem> {
  return (
    await apiFetch(`/api/board/cards/${cardNum(cardId)}/checklist`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    })
  ).json();
}

export async function updateChecklistItem(
  cardId: string,
  itemId: number,
  updates: { text?: string; done?: boolean }
): Promise<ApiChecklistItem> {
  return (
    await apiFetch(`/api/board/cards/${cardNum(cardId)}/checklist/${itemId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    })
  ).json();
}

export async function deleteChecklistItem(cardId: string, itemId: number): Promise<void> {
  await apiFetch(`/api/board/cards/${cardNum(cardId)}/checklist/${itemId}`, { method: "DELETE" });
}

// --- Comments ---

export interface ApiComment {
  id: number;
  author: string;
  text: string;
  created_at: string;
}

export async function listComments(cardId: string): Promise<ApiComment[]> {
  return (await apiFetch(`/api/board/cards/${cardNum(cardId)}/comments`)).json();
}

export async function addComment(cardId: string, text: string): Promise<ApiComment> {
  return (
    await apiFetch(`/api/board/cards/${cardNum(cardId)}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    })
  ).json();
}

export async function deleteComment(cardId: string, commentId: number): Promise<void> {
  await apiFetch(`/api/board/cards/${cardNum(cardId)}/comments/${commentId}`, { method: "DELETE" });
}

// --- Profile ---

export interface ApiUserProfile {
  username: string;
  display_name: string | null;
}

export async function getProfile(): Promise<ApiUserProfile> {
  return (await apiFetch("/api/auth/me")).json();
}

export async function updateProfile(updates: {
  display_name?: string;
  current_password?: string;
  new_password?: string;
}): Promise<ApiUserProfile> {
  return (
    await apiFetch("/api/auth/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    })
  ).json();
}

// --- Sprints ---

export async function listSprints(boardId?: number): Promise<ApiSprint[]> {
  const url = boardId ? `/api/sprints?board_id=${boardId}` : "/api/sprints";
  return (await apiFetch(url)).json();
}

export async function createSprint(
  name: string,
  goal: string,
  startDate: string | null,
  endDate: string | null,
  boardId?: number
): Promise<ApiSprint> {
  const url = boardId ? `/api/sprints?board_id=${boardId}` : "/api/sprints";
  return (
    await apiFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, goal, start_date: startDate, end_date: endDate }),
    })
  ).json();
}

export async function updateSprint(
  sprintId: number,
  updates: { name?: string; goal?: string; start_date?: string | null; end_date?: string | null; status?: string }
): Promise<ApiSprint> {
  return (
    await apiFetch(`/api/sprints/${sprintId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    })
  ).json();
}

export async function deleteSprint(sprintId: number): Promise<void> {
  await apiFetch(`/api/sprints/${sprintId}`, { method: "DELETE" });
}

export async function assignCardToSprint(cardId: string, sprintId: number | null): Promise<void> {
  await apiFetch(`/api/sprints/cards/${cardNum(cardId)}/assign`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sprint_id: sprintId }),
  });
}

export interface BurndownPoint {
  date: string;
  remaining: number;
}

export interface BurndownData {
  use_points: boolean;
  total: number;
  completed: number;
  ideal: BurndownPoint[];
  actual: BurndownPoint[];
}

export async function getSprintBurndown(sprintId: number): Promise<BurndownData> {
  return (await apiFetch(`/api/sprints/${sprintId}/burndown`)).json();
}

export interface VelocityPoint {
  id: number;
  name: string;
  completed_points: number;
  total_points: number;
  completed_cards: number;
  total_cards: number;
}

// --- Activity ---

export interface ActivityEvent {
  id: number;
  actor: string;
  action: string;
  details: Record<string, string | number | null>;
  card_id: number | null;
  sprint_id: number | null;
  created_at: string;
}

export async function getActivity(boardId?: number, limit = 30): Promise<ActivityEvent[]> {
  const params = new URLSearchParams();
  if (boardId) params.set("board_id", String(boardId));
  params.set("limit", String(limit));
  return (await apiFetch(`/api/activity?${params}`)).json();
}

export async function getSprintVelocity(boardId?: number): Promise<VelocityPoint[]> {
  const url = boardId ? `/api/sprints/velocity?board_id=${boardId}` : "/api/sprints/velocity";
  return (await apiFetch(url)).json();
}
