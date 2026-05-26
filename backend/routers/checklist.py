import sqlite3
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from database import db_conn
from deps import get_current_user
from routers.board import verify_card_belongs_to_user

router = APIRouter(prefix="/api/board/cards")


class ChecklistItemResponse(BaseModel):
    id: int
    text: str
    done: bool
    position: int


class CreateChecklistItemRequest(BaseModel):
    text: str


class UpdateChecklistItemRequest(BaseModel):
    text: str | None = None
    done: bool | None = None


def verify_item_belongs_to_card(item_id: int, card_id: int, conn: sqlite3.Connection) -> None:
    row = conn.execute(
        "SELECT id FROM checklist_items WHERE id = ? AND card_id = ?",
        (item_id, card_id),
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Checklist item not found")


@router.get("/{card_id}/checklist", response_model=list[ChecklistItemResponse])
def list_checklist_items(
    card_id: int,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    verify_card_belongs_to_user(card_id, username, conn)
    rows = conn.execute(
        "SELECT id, text, done, position FROM checklist_items WHERE card_id = ? ORDER BY position, id",
        (card_id,),
    ).fetchall()
    return [ChecklistItemResponse(id=r["id"], text=r["text"], done=bool(r["done"]), position=r["position"]) for r in rows]


@router.post("/{card_id}/checklist", status_code=201, response_model=ChecklistItemResponse)
def create_checklist_item(
    card_id: int,
    body: CreateChecklistItemRequest,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    verify_card_belongs_to_user(card_id, username, conn)
    if not body.text.strip():
        raise HTTPException(status_code=422, detail="Checklist item text cannot be empty")
    max_pos = conn.execute(
        "SELECT COALESCE(MAX(position), -1) FROM checklist_items WHERE card_id = ?",
        (card_id,),
    ).fetchone()[0]
    cur = conn.execute(
        "INSERT INTO checklist_items (card_id, text, done, position) VALUES (?, ?, 0, ?)",
        (card_id, body.text.strip(), max_pos + 1),
    )
    conn.commit()
    return ChecklistItemResponse(id=cur.lastrowid, text=body.text.strip(), done=False, position=max_pos + 1)


@router.put("/{card_id}/checklist/{item_id}", response_model=ChecklistItemResponse)
def update_checklist_item(
    card_id: int,
    item_id: int,
    body: UpdateChecklistItemRequest,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    verify_card_belongs_to_user(card_id, username, conn)
    verify_item_belongs_to_card(item_id, card_id, conn)
    row = conn.execute(
        "SELECT text, done, position FROM checklist_items WHERE id = ?", (item_id,)
    ).fetchone()
    new_text = body.text.strip() if body.text is not None else row["text"]
    new_done = int(body.done) if body.done is not None else row["done"]
    if body.text is not None and not new_text:
        raise HTTPException(status_code=422, detail="Checklist item text cannot be empty")
    conn.execute(
        "UPDATE checklist_items SET text = ?, done = ? WHERE id = ?",
        (new_text, new_done, item_id),
    )
    conn.commit()
    return ChecklistItemResponse(id=item_id, text=new_text, done=bool(new_done), position=row["position"])


@router.delete("/{card_id}/checklist/{item_id}")
def delete_checklist_item(
    card_id: int,
    item_id: int,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    verify_card_belongs_to_user(card_id, username, conn)
    verify_item_belongs_to_card(item_id, card_id, conn)
    conn.execute("DELETE FROM checklist_items WHERE id = ?", (item_id,))
    conn.commit()
    return {"ok": True}
