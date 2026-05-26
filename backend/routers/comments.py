import sqlite3
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from database import db_conn
from deps import get_current_user
from routers.board import verify_card_belongs_to_user

router = APIRouter(prefix="/api/board/cards")


class CommentResponse(BaseModel):
    id: int
    author: str
    text: str
    created_at: str


class CreateCommentRequest(BaseModel):
    text: str


@router.get("/{card_id}/comments", response_model=list[CommentResponse])
def list_comments(
    card_id: int,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    verify_card_belongs_to_user(card_id, username, conn)
    rows = conn.execute(
        "SELECT id, author, text, created_at FROM card_comments WHERE card_id = ? ORDER BY created_at ASC, id ASC",
        (card_id,),
    ).fetchall()
    return [CommentResponse(**dict(r)) for r in rows]


@router.post("/{card_id}/comments", status_code=201, response_model=CommentResponse)
def create_comment(
    card_id: int,
    body: CreateCommentRequest,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    verify_card_belongs_to_user(card_id, username, conn)
    if not body.text.strip():
        raise HTTPException(status_code=422, detail="Comment text cannot be empty")
    cur = conn.execute(
        "INSERT INTO card_comments (card_id, author, text) VALUES (?, ?, ?)",
        (card_id, username, body.text.strip()),
    )
    conn.commit()
    row = conn.execute(
        "SELECT id, author, text, created_at FROM card_comments WHERE id = ?",
        (cur.lastrowid,),
    ).fetchone()
    return CommentResponse(**dict(row))


@router.delete("/{card_id}/comments/{comment_id}")
def delete_comment(
    card_id: int,
    comment_id: int,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    verify_card_belongs_to_user(card_id, username, conn)
    row = conn.execute(
        "SELECT id, author FROM card_comments WHERE id = ? AND card_id = ?",
        (comment_id, card_id),
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Comment not found")
    if row["author"] != username:
        raise HTTPException(status_code=403, detail="Cannot delete another user's comment")
    conn.execute("DELETE FROM card_comments WHERE id = ?", (comment_id,))
    conn.commit()
    return {"ok": True}
