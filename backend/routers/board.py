import sqlite3
from typing import Annotated, Literal, Union

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from database import db_conn
from deps import get_current_user
from activity_helpers import log_activity

router = APIRouter(prefix="/api/board")


# --- Models ---

VALID_PRIORITIES = {"none", "low", "medium", "high", "urgent"}


class LabelRef(BaseModel):
    id: int
    name: str
    color: str


class ChecklistItemRef(BaseModel):
    id: int
    text: str
    done: bool
    position: int


class CardResponse(BaseModel):
    id: int
    title: str
    details: str
    position: int
    priority: str = "none"
    due_date: str | None = None
    story_points: int | None = None
    assignee: str | None = None
    sprint_id: int | None = None
    labels: list[LabelRef] = []
    checklist: list[ChecklistItemRef] = []


class ColumnResponse(BaseModel):
    id: int
    title: str
    position: int
    wip_limit: int | None = None
    cards: list[CardResponse]


class BoardResponse(BaseModel):
    columns: list[ColumnResponse]
    labels: list[LabelRef] = []


class RenameColumnRequest(BaseModel):
    title: str


class CreateColumnRequest(BaseModel):
    title: str


class CreateCardRequest(BaseModel):
    column_id: int
    title: str
    details: str = ""
    priority: str = "none"
    due_date: str | None = None
    story_points: int | None = None
    assignee: str | None = None


class UpdateCardRequest(BaseModel):
    title: str
    details: str
    priority: str = "none"
    due_date: str | None = None
    story_points: int | None = None
    assignee: str | None = None


class UpdateWipLimitRequest(BaseModel):
    wip_limit: int | None = None


class MoveCardRequest(BaseModel):
    column_id: int
    position: int = Field(ge=0)


# --- AI op models (live here so apply_operation can reference them) ---

class CreateCardOp(BaseModel):
    type: Literal["create_card"]
    column_id: int
    title: str
    details: str = ""
    priority: str = "none"
    due_date: str | None = None
    story_points: int | None = None


class UpdateCardOp(BaseModel):
    type: Literal["update_card"]
    card_id: int
    title: str
    details: str
    priority: str = "none"
    due_date: str | None = None
    story_points: int | None = None


class DeleteCardOp(BaseModel):
    type: Literal["delete_card"]
    card_id: int


class MoveCardOp(BaseModel):
    type: Literal["move_card"]
    card_id: int
    column_id: int
    position: int = Field(ge=0)


class RenameColumnOp(BaseModel):
    type: Literal["rename_column"]
    column_id: int
    title: str


BoardOp = Annotated[
    Union[CreateCardOp, UpdateCardOp, DeleteCardOp, MoveCardOp, RenameColumnOp],
    Field(discriminator="type"),
]


# --- Helpers ---

def get_user_board_id(username: str, conn: sqlite3.Connection, board_id: int | None = None) -> int:
    if board_id is not None:
        row = conn.execute(
            "SELECT b.id FROM boards b JOIN users u ON u.id = b.user_id WHERE b.id = ? AND u.username = ?",
            (board_id, username),
        ).fetchone()
    else:
        row = conn.execute(
            "SELECT b.id FROM boards b JOIN users u ON u.id = b.user_id WHERE u.username = ? ORDER BY b.id LIMIT 1",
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


def verify_column_belongs_to_user(column_id: int, username: str, conn: sqlite3.Connection) -> None:
    row = conn.execute(
        """SELECT col.id FROM columns col
           JOIN boards b ON b.id = col.board_id
           JOIN users u ON u.id = b.user_id
           WHERE col.id = ? AND u.username = ?""",
        (column_id, username),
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


def verify_card_belongs_to_user(card_id: int, username: str, conn: sqlite3.Connection) -> None:
    row = conn.execute(
        """SELECT c.id FROM cards c
           JOIN columns col ON col.id = c.column_id
           JOIN boards b ON b.id = col.board_id
           JOIN users u ON u.id = b.user_id
           WHERE c.id = ? AND u.username = ?""",
        (card_id, username),
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Card not found")


def fetch_board(username: str, conn: sqlite3.Connection, board_id: int | None = None) -> BoardResponse:
    board_id = get_user_board_id(username, conn, board_id)
    # Fetch available labels for this board
    label_rows = conn.execute(
        "SELECT id, name, color FROM labels WHERE board_id = ? ORDER BY id",
        (board_id,),
    ).fetchall()
    board_labels = [LabelRef(**dict(r)) for r in label_rows]

    cols = conn.execute(
        "SELECT id, title, position, wip_limit FROM columns WHERE board_id = ? ORDER BY position",
        (board_id,),
    ).fetchall()
    columns = []
    for col in cols:
        cards = conn.execute(
            "SELECT id, title, details, position, priority, due_date, story_points, assignee, sprint_id FROM cards WHERE column_id = ? ORDER BY position",
            (col["id"],),
        ).fetchall()
        card_list = []
        for c in cards:
            card_label_rows = conn.execute(
                """SELECT l.id, l.name, l.color FROM labels l
                   JOIN card_labels cl ON cl.label_id = l.id
                   WHERE cl.card_id = ? ORDER BY l.id""",
                (c["id"],),
            ).fetchall()
            checklist_rows = conn.execute(
                "SELECT id, text, done, position FROM checklist_items WHERE card_id = ? ORDER BY position, id",
                (c["id"],),
            ).fetchall()
            card_list.append(
                CardResponse(
                    **dict(c),
                    labels=[LabelRef(**dict(lr)) for lr in card_label_rows],
                    checklist=[
                        ChecklistItemRef(id=r["id"], text=r["text"], done=bool(r["done"]), position=r["position"])
                        for r in checklist_rows
                    ],
                )
            )
        columns.append(
            ColumnResponse(
                id=col["id"],
                title=col["title"],
                position=col["position"],
                wip_limit=col["wip_limit"],
                cards=card_list,
            )
        )
    return BoardResponse(columns=columns, labels=board_labels)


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
            "INSERT INTO cards (column_id, title, details, position, priority, due_date, story_points, assignee) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (op.column_id, op.title, op.details, max_pos + 1, op.priority, op.due_date, op.story_points, None),
        )
    elif isinstance(op, UpdateCardOp):
        verify_card_ownership(op.card_id, board_id, conn)
        conn.execute(
            "UPDATE cards SET title = ?, details = ?, priority = ?, due_date = ?, story_points = ? WHERE id = ?",
            (op.title, op.details, op.priority, op.due_date, op.story_points, op.card_id),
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


# --- Routes ---

@router.get("", response_model=BoardResponse)
def get_board(
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
    board_id: int | None = None,
):
    return fetch_board(username, conn, board_id)


@router.post("/columns", status_code=201)
def create_column(
    body: CreateColumnRequest,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
    board_id: int | None = None,
):
    bid = get_user_board_id(username, conn, board_id)
    max_pos = conn.execute(
        "SELECT COALESCE(MAX(position), -1) FROM columns WHERE board_id = ?", (bid,)
    ).fetchone()[0]
    cur = conn.execute(
        "INSERT INTO columns (board_id, title, position) VALUES (?, ?, ?)",
        (bid, body.title.strip() or "New Column", max_pos + 1),
    )
    conn.commit()
    return {"id": cur.lastrowid, "title": body.title.strip() or "New Column", "position": max_pos + 1, "cards": []}


@router.put("/columns/{column_id}")
def rename_column(
    column_id: int,
    body: RenameColumnRequest,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    verify_column_belongs_to_user(column_id, username, conn)
    conn.execute("UPDATE columns SET title = ? WHERE id = ?", (body.title, column_id))
    conn.commit()
    return {"ok": True}


@router.put("/columns/{column_id}/wip_limit")
def set_wip_limit(
    column_id: int,
    body: UpdateWipLimitRequest,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    verify_column_belongs_to_user(column_id, username, conn)
    conn.execute("UPDATE columns SET wip_limit = ? WHERE id = ?", (body.wip_limit, column_id))
    conn.commit()
    return {"ok": True}


@router.delete("/columns/{column_id}")
def delete_column(
    column_id: int,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    verify_column_belongs_to_user(column_id, username, conn)
    # Get board_id for this column to check we won't leave < 1 column
    row = conn.execute("SELECT board_id FROM columns WHERE id = ?", (column_id,)).fetchone()
    total = conn.execute("SELECT COUNT(*) FROM columns WHERE board_id = ?", (row["board_id"],)).fetchone()[0]
    if total <= 1:
        raise HTTPException(status_code=400, detail="Cannot delete the only column")
    # Cascade deletes cards due to FK
    conn.execute("DELETE FROM columns WHERE id = ?", (column_id,))
    conn.commit()
    return {"ok": True}


@router.post("/cards", status_code=201)
def create_card(
    body: CreateCardRequest,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    if body.priority not in VALID_PRIORITIES:
        raise HTTPException(status_code=422, detail=f"Invalid priority: {body.priority}")
    verify_column_belongs_to_user(body.column_id, username, conn)
    max_pos = conn.execute(
        "SELECT COALESCE(MAX(position), -1) FROM cards WHERE column_id = ?",
        (body.column_id,),
    ).fetchone()[0]
    cur = conn.execute(
        "INSERT INTO cards (column_id, title, details, position, priority, due_date, story_points, assignee) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (body.column_id, body.title, body.details, max_pos + 1, body.priority, body.due_date, body.story_points, body.assignee),
    )
    new_card_id = cur.lastrowid
    col_row = conn.execute("SELECT board_id, title FROM columns WHERE id = ?", (body.column_id,)).fetchone()
    log_activity(conn, col_row["board_id"], username, "card_created",
                 {"title": body.title, "column": col_row["title"]}, card_id=new_card_id)
    conn.commit()
    return {
        "id": new_card_id,
        "column_id": body.column_id,
        "title": body.title,
        "details": body.details,
        "position": max_pos + 1,
        "priority": body.priority,
        "due_date": body.due_date,
        "story_points": body.story_points,
        "assignee": body.assignee,
        "sprint_id": None,
        "labels": [],
        "checklist": [],
    }


@router.put("/cards/{card_id}")
def update_card(
    card_id: int,
    body: UpdateCardRequest,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    if body.priority not in VALID_PRIORITIES:
        raise HTTPException(status_code=422, detail=f"Invalid priority: {body.priority}")
    verify_card_belongs_to_user(card_id, username, conn)
    old = conn.execute("SELECT title FROM cards WHERE id = ?", (card_id,)).fetchone()
    conn.execute(
        "UPDATE cards SET title = ?, details = ?, priority = ?, due_date = ?, story_points = ?, assignee = ? WHERE id = ?",
        (body.title, body.details, body.priority, body.due_date, body.story_points, body.assignee, card_id),
    )
    board_row = conn.execute(
        """SELECT b.id FROM boards b JOIN columns col ON col.board_id = b.id
           JOIN cards c ON c.column_id = col.id WHERE c.id = ?""", (card_id,)
    ).fetchone()
    if board_row:
        log_activity(conn, board_row["id"], username, "card_updated",
                     {"title": body.title, "old_title": old["title"]}, card_id=card_id)
    conn.commit()
    return {"ok": True}


@router.delete("/cards/{card_id}")
def delete_card(
    card_id: int,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    verify_card_belongs_to_user(card_id, username, conn)
    card = conn.execute(
        """SELECT c.column_id, c.position, c.title, col.board_id FROM cards c
           JOIN columns col ON col.id = c.column_id WHERE c.id = ?""", (card_id,)
    ).fetchone()
    log_activity(conn, card["board_id"], username, "card_deleted",
                 {"title": card["title"]}, card_id=card_id)
    conn.execute("DELETE FROM cards WHERE id = ?", (card_id,))
    conn.execute(
        "UPDATE cards SET position = position - 1 WHERE column_id = ? AND position > ?",
        (card["column_id"], card["position"]),
    )
    conn.commit()
    return {"ok": True}


@router.put("/cards/{card_id}/move")
def move_card(
    card_id: int,
    body: MoveCardRequest,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    verify_card_belongs_to_user(card_id, username, conn)
    verify_column_belongs_to_user(body.column_id, username, conn)
    card_row = conn.execute(
        """SELECT c.title, c.column_id, src.title AS src_col, src.board_id,
                  tgt.title AS tgt_col
           FROM cards c
           JOIN columns src ON src.id = c.column_id
           JOIN columns tgt ON tgt.id = ?
           WHERE c.id = ?""",
        (body.column_id, card_id),
    ).fetchone()
    _do_move_card(card_id, body.column_id, body.position, conn)
    if card_row and card_row["column_id"] != body.column_id:
        log_activity(conn, card_row["board_id"], username, "card_moved",
                     {"title": card_row["title"], "from": card_row["src_col"], "to": card_row["tgt_col"]},
                     card_id=card_id)
    conn.commit()
    return {"ok": True}
