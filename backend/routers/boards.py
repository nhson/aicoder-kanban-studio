import sqlite3
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from database import db_conn, create_default_board
from deps import get_current_user

router = APIRouter(prefix="/api/boards")


class BoardSummary(BaseModel):
    id: int
    name: str
    card_count: int


class CreateBoardRequest(BaseModel):
    name: str


class RenameBoardRequest(BaseModel):
    name: str


def get_user_id(username: str, conn: sqlite3.Connection) -> int:
    row = conn.execute("SELECT id FROM users WHERE username = ?", (username,)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="User not found")
    return row["id"]


def verify_board_ownership(board_id: int, user_id: int, conn: sqlite3.Connection) -> None:
    row = conn.execute(
        "SELECT id FROM boards WHERE id = ? AND user_id = ?", (board_id, user_id)
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Board not found")


@router.get("", response_model=list[BoardSummary])
def list_boards(
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    user_id = get_user_id(username, conn)
    rows = conn.execute(
        """SELECT b.id, b.name,
               (SELECT COUNT(*) FROM cards c
                JOIN columns col ON col.id = c.column_id
                WHERE col.board_id = b.id) AS card_count
           FROM boards b WHERE b.user_id = ?
           ORDER BY b.id""",
        (user_id,),
    ).fetchall()
    return [BoardSummary(**dict(r)) for r in rows]


@router.post("", status_code=201)
def create_board(
    body: CreateBoardRequest,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    if not body.name.strip():
        raise HTTPException(status_code=422, detail="Board name cannot be empty")
    user_id = get_user_id(username, conn)
    board_id = create_default_board(user_id, conn, name=body.name.strip())
    conn.commit()
    return {"id": board_id, "name": body.name.strip()}


@router.put("/{board_id}")
def rename_board(
    board_id: int,
    body: RenameBoardRequest,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    if not body.name.strip():
        raise HTTPException(status_code=422, detail="Board name cannot be empty")
    user_id = get_user_id(username, conn)
    verify_board_ownership(board_id, user_id, conn)
    conn.execute("UPDATE boards SET name = ? WHERE id = ?", (body.name.strip(), board_id))
    conn.commit()
    return {"ok": True}


@router.delete("/{board_id}")
def delete_board(
    board_id: int,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    user_id = get_user_id(username, conn)
    verify_board_ownership(board_id, user_id, conn)
    total = conn.execute("SELECT COUNT(*) FROM boards WHERE user_id = ?", (user_id,)).fetchone()[0]
    if total <= 1:
        raise HTTPException(status_code=400, detail="Cannot delete your only board")
    conn.execute("DELETE FROM boards WHERE id = ?", (board_id,))
    conn.commit()
    return {"ok": True}
