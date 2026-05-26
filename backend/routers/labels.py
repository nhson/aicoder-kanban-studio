import sqlite3
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from database import db_conn
from deps import get_current_user
from routers.board import get_user_board_id, verify_card_belongs_to_user

router = APIRouter(prefix="/api/labels")

PRESET_COLORS = [
    "#ef4444", "#f97316", "#eab308", "#22c55e",
    "#06b6d4", "#3b82f6", "#8b5cf6", "#ec4899",
]


class LabelResponse(BaseModel):
    id: int
    name: str
    color: str


class CreateLabelRequest(BaseModel):
    name: str
    color: str = "#3b82f6"


class UpdateLabelRequest(BaseModel):
    name: str
    color: str


class AssignLabelRequest(BaseModel):
    label_id: int


def get_user_id(username: str, conn: sqlite3.Connection) -> int:
    row = conn.execute("SELECT id FROM users WHERE username = ?", (username,)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="User not found")
    return row["id"]


def verify_label_ownership(label_id: int, username: str, conn: sqlite3.Connection) -> None:
    row = conn.execute(
        """SELECT l.id FROM labels l
           JOIN boards b ON b.id = l.board_id
           JOIN users u ON u.id = b.user_id
           WHERE l.id = ? AND u.username = ?""",
        (label_id, username),
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Label not found")


@router.get("", response_model=list[LabelResponse])
def list_labels(
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
    board_id: int | None = None,
):
    bid = get_user_board_id(username, conn, board_id)
    rows = conn.execute(
        "SELECT id, name, color FROM labels WHERE board_id = ? ORDER BY id",
        (bid,),
    ).fetchall()
    return [LabelResponse(**dict(r)) for r in rows]


@router.post("", status_code=201, response_model=LabelResponse)
def create_label(
    body: CreateLabelRequest,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
    board_id: int | None = None,
):
    if not body.name.strip():
        raise HTTPException(status_code=422, detail="Label name cannot be empty")
    bid = get_user_board_id(username, conn, board_id)
    cur = conn.execute(
        "INSERT INTO labels (board_id, name, color) VALUES (?, ?, ?)",
        (bid, body.name.strip(), body.color),
    )
    conn.commit()
    return LabelResponse(id=cur.lastrowid, name=body.name.strip(), color=body.color)


@router.put("/{label_id}", response_model=LabelResponse)
def update_label(
    label_id: int,
    body: UpdateLabelRequest,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    verify_label_ownership(label_id, username, conn)
    if not body.name.strip():
        raise HTTPException(status_code=422, detail="Label name cannot be empty")
    conn.execute(
        "UPDATE labels SET name = ?, color = ? WHERE id = ?",
        (body.name.strip(), body.color, label_id),
    )
    conn.commit()
    return LabelResponse(id=label_id, name=body.name.strip(), color=body.color)


@router.delete("/{label_id}")
def delete_label(
    label_id: int,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    verify_label_ownership(label_id, username, conn)
    conn.execute("DELETE FROM labels WHERE id = ?", (label_id,))
    conn.commit()
    return {"ok": True}


@router.post("/cards/{card_id}/assign")
def assign_label(
    card_id: int,
    body: AssignLabelRequest,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    verify_card_belongs_to_user(card_id, username, conn)
    verify_label_ownership(body.label_id, username, conn)
    conn.execute(
        "INSERT OR IGNORE INTO card_labels (card_id, label_id) VALUES (?, ?)",
        (card_id, body.label_id),
    )
    conn.commit()
    return {"ok": True}


@router.delete("/cards/{card_id}/assign/{label_id}")
def unassign_label(
    card_id: int,
    label_id: int,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    verify_card_belongs_to_user(card_id, username, conn)
    conn.execute(
        "DELETE FROM card_labels WHERE card_id = ? AND label_id = ?",
        (card_id, label_id),
    )
    conn.commit()
    return {"ok": True}
