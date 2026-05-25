import os
import sqlite3
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Annotated

import jwt
from fastapi import Cookie, Depends, FastAPI, HTTPException
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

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

    card = conn.execute(
        "SELECT column_id, position FROM cards WHERE id = ?", (card_id,)
    ).fetchone()
    src_col, src_pos = card["column_id"], card["position"]
    tgt_col, tgt_pos = body.column_id, body.position

    if src_col == tgt_col and src_pos == tgt_pos:
        return {"ok": True}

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
    conn.commit()
    return {"ok": True}


# --- Static files ---

static_dir = Path(__file__).parent / "static"
if static_dir.exists():
    app.mount("/", StaticFiles(directory=str(static_dir), html=True), name="static")
