import type { BoardData } from "@/lib/kanban";

export class ApiError extends Error {
  constructor(public status: number) {
    super(String(status));
  }
}

export interface ApiCard {
  id: number;
  title: string;
  details: string;
  position: number;
}

export interface ApiColumn {
  id: number;
  title: string;
  position: number;
  cards: ApiCard[];
}

export interface ApiBoard {
  columns: ApiColumn[];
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
      cards[id] = { id, title: c.title, details: c.details };
    });
    return {
      id: `col-${col.id}`,
      title: col.title,
      cardIds: sorted.map((c) => `card-${c.id}`),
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
  details: string
): Promise<ApiCard> {
  return (
    await apiFetch("/api/board/cards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ column_id: Number(colNum(columnId)), title, details }),
    })
  ).json();
}

export async function updateCard(
  cardId: string,
  title: string,
  details: string
): Promise<void> {
  await apiFetch(`/api/board/cards/${cardNum(cardId)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, details }),
  });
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
