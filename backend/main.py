import json
import os
import sqlite3
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Annotated, Literal, Union

import httpx
import jwt
from fastapi import Cookie, Depends, FastAPI, HTTPException
from fastapi.responses import JSONResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from database import db_conn, init_db, seed_user

SECRET_KEY = os.getenv("SECRET_KEY", "dev-secret-key")
ALGORITHM = "HS256"


# --- Auth ---

class LoginRequest(BaseModel):
    username: str
    password: str


def create_token() -> str:
    payload = {
        "sub": "user",
        "exp": datetime.now(timezone.utc) + timedelta(hours=24),
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def get_current_user(session: Annotated[str | None, Cookie()] = None) -> str:
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(session, SECRET_KEY, algorithms=[ALGORITHM])
        return payload["sub"]
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid session")


# --- Board models ---

class CardResponse(BaseModel):
    id: int
    title: str
    details: str
    position: int


class ColumnResponse(BaseModel):
    id: int
    title: str
    position: int
    cards: list[CardResponse]


class BoardResponse(BaseModel):
    columns: list[ColumnResponse]


class RenameColumnRequest(BaseModel):
    title: str


class CreateCardRequest(BaseModel):
    column_id: int
    title: str
    details: str = ""


class UpdateCardRequest(BaseModel):
    title: str
    details: str


class MoveCardRequest(BaseModel):
    column_id: int
    position: int


# --- AI models ---

class CreateCardOp(BaseModel):
    type: Literal["create_card"]
    column_id: int
    title: str
    details: str = ""


class UpdateCardOp(BaseModel):
    type: Literal["update_card"]
    card_id: int
    title: str
    details: str


class DeleteCardOp(BaseModel):
    type: Literal["delete_card"]
    card_id: int


class MoveCardOp(BaseModel):
    type: Literal["move_card"]
    card_id: int
    column_id: int
    position: int


class RenameColumnOp(BaseModel):
    type: Literal["rename_column"]
    column_id: int
    title: str


BoardOp = Annotated[
    Union[CreateCardOp, UpdateCardOp, DeleteCardOp, MoveCardOp, RenameColumnOp],
    Field(discriminator="type"),
]


class BoardUpdate(BaseModel):
    operations: list[BoardOp] = []


class AIChatResponse(BaseModel):
    reply: str
    board_update: BoardUpdate | None = None


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    message: str
    history: list[ChatMessage] = []


# --- Helpers ---

def get_user_board_id(username: str, conn: sqlite3.Connection) -> int:
    row = conn.execute(
        "SELECT b.id FROM boards b JOIN users u ON u.id = b.user_id WHERE u.username = ?",
        (username,),
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Board not found")
    return row["id"]


def verify_column_ownership(column_id: int, board_id: int, conn: sqlite3.Connection) -> None:
    row = conn.execute(
        "SELECT id FROM columns WHERE id = ? AND board_id = ?", (column_id, board_id)
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Column not found")


def verify_card_ownership(card_id: int, board_id: int, conn: sqlite3.Connection) -> None:
    row = conn.execute(
        """SELECT c.id FROM cards c
           JOIN columns col ON col.id = c.column_id
           WHERE c.id = ? AND col.board_id = ?""",
        (card_id, board_id),
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Card not found")


def fetch_board(username: str, conn: sqlite3.Connection) -> BoardResponse:
    board_id = get_user_board_id(username, conn)
    cols = conn.execute(
        "SELECT id, title, position FROM columns WHERE board_id = ? ORDER BY position",
        (board_id,),
    ).fetchall()
    columns = []
    for col in cols:
        cards = conn.execute(
            "SELECT id, title, details, position FROM cards WHERE column_id = ? ORDER BY position",
            (col["id"],),
        ).fetchall()
        columns.append(
            ColumnResponse(
                id=col["id"],
                title=col["title"],
                position=col["position"],
                cards=[CardResponse(**dict(c)) for c in cards],
            )
        )
    return BoardResponse(columns=columns)


def _do_move_card(card_id: int, tgt_col: int, tgt_pos: int, conn: sqlite3.Connection) -> None:
    card = conn.execute(
        "SELECT column_id, position FROM cards WHERE id = ?", (card_id,)
    ).fetchone()
    src_col, src_pos = card["column_id"], card["position"]

    if src_col == tgt_col and src_pos == tgt_pos:
        return

    if src_col == tgt_col:
        if src_pos < tgt_pos:
            conn.execute(
                "UPDATE cards SET position = position - 1 WHERE column_id = ? AND position > ? AND position <= ?",
                (src_col, src_pos, tgt_pos),
            )
        else:
            conn.execute(
                "UPDATE cards SET position = position + 1 WHERE column_id = ? AND position >= ? AND position < ?",
                (src_col, tgt_pos, src_pos),
            )
    else:
        conn.execute(
            "UPDATE cards SET position = position - 1 WHERE column_id = ? AND position > ?",
            (src_col, src_pos),
        )
        conn.execute(
            "UPDATE cards SET position = position + 1 WHERE column_id = ? AND position >= ?",
            (tgt_col, tgt_pos),
        )

    conn.execute(
        "UPDATE cards SET column_id = ?, position = ? WHERE id = ?",
        (tgt_col, tgt_pos, card_id),
    )


def apply_operation(op: BoardOp, board_id: int, conn: sqlite3.Connection) -> None:
    if isinstance(op, CreateCardOp):
        verify_column_ownership(op.column_id, board_id, conn)
        max_pos = conn.execute(
            "SELECT COALESCE(MAX(position), -1) FROM cards WHERE column_id = ?",
            (op.column_id,),
        ).fetchone()[0]
        conn.execute(
            "INSERT INTO cards (column_id, title, details, position) VALUES (?, ?, ?, ?)",
            (op.column_id, op.title, op.details, max_pos + 1),
        )
    elif isinstance(op, UpdateCardOp):
        verify_card_ownership(op.card_id, board_id, conn)
        conn.execute(
            "UPDATE cards SET title = ?, details = ? WHERE id = ?",
            (op.title, op.details, op.card_id),
        )
    elif isinstance(op, DeleteCardOp):
        verify_card_ownership(op.card_id, board_id, conn)
        card = conn.execute(
            "SELECT column_id, position FROM cards WHERE id = ?", (op.card_id,)
        ).fetchone()
        conn.execute("DELETE FROM cards WHERE id = ?", (op.card_id,))
        conn.execute(
            "UPDATE cards SET position = position - 1 WHERE column_id = ? AND position > ?",
            (card["column_id"], card["position"]),
        )
    elif isinstance(op, MoveCardOp):
        verify_card_ownership(op.card_id, board_id, conn)
        verify_column_ownership(op.column_id, board_id, conn)
        _do_move_card(op.card_id, op.column_id, op.position, conn)
    elif isinstance(op, RenameColumnOp):
        verify_column_ownership(op.column_id, board_id, conn)
        conn.execute(
            "UPDATE columns SET title = ? WHERE id = ?", (op.title, op.column_id)
        )


def build_system_prompt(board: BoardResponse) -> str:
    board_json = json.dumps(board.model_dump(), indent=2)
    return f"""You are a helpful Kanban board assistant. Help the user manage their tasks.

Current board state (use these exact integer IDs in operations):
{board_json}

You MUST respond with valid JSON only, in this exact structure:
{{
  "reply": "<your conversational response>",
  "board_update": {{
    "operations": [<list of operations, or empty []>]
  }}
}}

Set board_update to null if no board changes are needed:
{{
  "reply": "<your response>",
  "board_update": null
}}

Supported operations (all IDs are integers from the board state above):
- {{"type": "create_card", "column_id": <int>, "title": "<str>", "details": "<str>"}}
- {{"type": "update_card", "card_id": <int>, "title": "<str>", "details": "<str>"}}
- {{"type": "delete_card", "card_id": <int>}}
- {{"type": "move_card", "card_id": <int>, "column_id": <int>, "position": <int>}}
- {{"type": "rename_column", "column_id": <int>, "title": "<str>"}}

position is the 0-based index within the target column. Be concise and helpful."""


# --- App ---

@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(lifespan=lifespan)


# --- Health ---

@app.get("/api/health")
def health():
    return {"status": "ok"}


# --- Auth routes ---

@app.post("/api/auth/login")
def login(
    credentials: LoginRequest,
    conn: sqlite3.Connection = Depends(db_conn),
):
    if credentials.username != "user" or credentials.password != "password":
        raise HTTPException(status_code=401, detail="Invalid credentials")
    seed_user(credentials.username, conn)
    token = create_token()
    response = JSONResponse({"ok": True})
    response.set_cookie(key="session", value=token, httponly=True, samesite="lax")
    return response


@app.post("/api/auth/logout")
def logout():
    response = JSONResponse({"ok": True})
    response.delete_cookie(key="session")
    return response


@app.get("/api/auth/me")
def me(username: Annotated[str, Depends(get_current_user)]):
    return {"username": username}


# --- Board routes ---

@app.get("/api/board", response_model=BoardResponse)
def get_board(
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    return fetch_board(username, conn)


@app.put("/api/board/columns/{column_id}")
def rename_column(
    column_id: int,
    body: RenameColumnRequest,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    board_id = get_user_board_id(username, conn)
    verify_column_ownership(column_id, board_id, conn)
    conn.execute("UPDATE columns SET title = ? WHERE id = ?", (body.title, column_id))
    conn.commit()
    return {"ok": True}


@app.post("/api/board/cards", status_code=201)
def create_card(
    body: CreateCardRequest,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    board_id = get_user_board_id(username, conn)
    verify_column_ownership(body.column_id, board_id, conn)
    max_pos = conn.execute(
        "SELECT COALESCE(MAX(position), -1) FROM cards WHERE column_id = ?",
        (body.column_id,),
    ).fetchone()[0]
    cur = conn.execute(
        "INSERT INTO cards (column_id, title, details, position) VALUES (?, ?, ?, ?)",
        (body.column_id, body.title, body.details, max_pos + 1),
    )
    conn.commit()
    return {
        "id": cur.lastrowid,
        "column_id": body.column_id,
        "title": body.title,
        "details": body.details,
        "position": max_pos + 1,
    }


@app.put("/api/board/cards/{card_id}")
def update_card(
    card_id: int,
    body: UpdateCardRequest,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    board_id = get_user_board_id(username, conn)
    verify_card_ownership(card_id, board_id, conn)
    conn.execute(
        "UPDATE cards SET title = ?, details = ? WHERE id = ?",
        (body.title, body.details, card_id),
    )
    conn.commit()
    return {"ok": True}


@app.delete("/api/board/cards/{card_id}")
def delete_card(
    card_id: int,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    board_id = get_user_board_id(username, conn)
    verify_card_ownership(card_id, board_id, conn)
    card = conn.execute(
        "SELECT column_id, position FROM cards WHERE id = ?", (card_id,)
    ).fetchone()
    conn.execute("DELETE FROM cards WHERE id = ?", (card_id,))
    conn.execute(
        "UPDATE cards SET position = position - 1 WHERE column_id = ? AND position > ?",
        (card["column_id"], card["position"]),
    )
    conn.commit()
    return {"ok": True}


@app.put("/api/board/cards/{card_id}/move")
def move_card(
    card_id: int,
    body: MoveCardRequest,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    board_id = get_user_board_id(username, conn)
    verify_card_ownership(card_id, board_id, conn)
    verify_column_ownership(body.column_id, board_id, conn)
    _do_move_card(card_id, body.column_id, body.position, conn)
    conn.commit()
    return {"ok": True}


# --- AI ---

@app.get("/api/ai/ping", response_class=PlainTextResponse)
def ai_ping():
    api_key = os.getenv("OPENROUTER_API_KEY", "")
    if not api_key:
        raise HTTPException(status_code=500, detail="OPENROUTER_API_KEY not configured")
    resp = httpx.post(
        "https://openrouter.ai/api/v1/chat/completions",
        headers={"Authorization": f"Bearer {api_key}"},
        json={
            "model": "openai/gpt-oss-120b",
            "messages": [{"role": "user", "content": "What is 2+2?"}],
        },
        timeout=30,
    )
    resp.raise_for_status()
    return resp.json()["choices"][0]["message"]["content"]


@app.post("/api/chat")
def chat(
    body: ChatRequest,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    api_key = os.getenv("OPENROUTER_API_KEY", "")
    if not api_key:
        raise HTTPException(status_code=500, detail="OPENROUTER_API_KEY not configured")

    board = fetch_board(username, conn)
    messages = [{"role": "system", "content": build_system_prompt(board)}]
    for msg in body.history:
        messages.append({"role": msg.role, "content": msg.content})
    messages.append({"role": "user", "content": body.message})

    resp = httpx.post(
        "https://openrouter.ai/api/v1/chat/completions",
        headers={"Authorization": f"Bearer {api_key}"},
        json={
            "model": "openai/gpt-oss-120b",
            "messages": messages,
            "response_format": {"type": "json_object"},
        },
        timeout=60,
    )
    resp.raise_for_status()
    content = resp.json()["choices"][0]["message"]["content"]

    try:
        ai_resp = AIChatResponse.model_validate_json(content)
    except Exception:
        return {"reply": "I had trouble processing that. Please try again.", "board_updated": False}

    board_updated = False
    if ai_resp.board_update and ai_resp.board_update.operations:
        board_id = get_user_board_id(username, conn)
        for op in ai_resp.board_update.operations:
            try:
                apply_operation(op, board_id, conn)
                board_updated = True
            except Exception:
                pass
        conn.commit()

    return {"reply": ai_resp.reply, "board_updated": board_updated}


# --- Static files ---

static_dir = Path(__file__).parent / "static"
if static_dir.exists():
    app.mount("/", StaticFiles(directory=str(static_dir), html=True), name="static")
