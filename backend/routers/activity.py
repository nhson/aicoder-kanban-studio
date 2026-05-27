import json
import sqlite3
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from database import db_conn
from deps import get_current_user
from routers.board import get_user_board_id

router = APIRouter(prefix="/api/activity")


class ActivityEvent(BaseModel):
    id: int
    actor: str
    action: str
    details: dict
    card_id: int | None
    sprint_id: int | None
    created_at: str


@router.get("", response_model=list[ActivityEvent])
def list_activity(
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
    board_id: int | None = None,
    limit: int = 30,
):
    bid = get_user_board_id(username, conn, board_id)
    rows = conn.execute(
        """SELECT id, actor, action, details, card_id, sprint_id, created_at
           FROM card_activity WHERE board_id = ?
           ORDER BY id DESC LIMIT ?""",
        (bid, min(limit, 100)),
    ).fetchall()
    return [
        ActivityEvent(
            id=r["id"],
            actor=r["actor"],
            action=r["action"],
            details=json.loads(r["details"]),
            card_id=r["card_id"],
            sprint_id=r["sprint_id"],
            created_at=r["created_at"],
        )
        for r in rows
    ]
