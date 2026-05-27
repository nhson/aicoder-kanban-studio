import sqlite3
from datetime import date, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from database import db_conn
from deps import get_current_user
from routers.board import get_user_board_id, verify_card_belongs_to_user
from activity_helpers import log_activity

router = APIRouter(prefix="/api/sprints")

VALID_STATUSES = {"planned", "active", "completed"}


class SprintResponse(BaseModel):
    id: int
    name: str
    goal: str
    start_date: str | None
    end_date: str | None
    status: str
    total_points: int = 0
    completed_points: int = 0
    total_cards: int = 0
    completed_cards: int = 0


class CreateSprintRequest(BaseModel):
    name: str
    goal: str = ""
    start_date: str | None = None
    end_date: str | None = None


class UpdateSprintRequest(BaseModel):
    name: str | None = None
    goal: str | None = None
    start_date: str | None = None
    end_date: str | None = None
    status: str | None = None


class AssignSprintRequest(BaseModel):
    sprint_id: int | None = None


def verify_sprint_ownership(sprint_id: int, username: str, conn: sqlite3.Connection) -> None:
    row = conn.execute(
        """SELECT s.id FROM sprints s
           JOIN boards b ON b.id = s.board_id
           JOIN users u ON u.id = b.user_id
           WHERE s.id = ? AND u.username = ?""",
        (sprint_id, username),
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Sprint not found")


def _sprint_stats(sprint_id: int, conn: sqlite3.Connection) -> dict:
    rows = conn.execute(
        "SELECT story_points, column_id FROM cards WHERE sprint_id = ?",
        (sprint_id,),
    ).fetchall()
    if not rows:
        return {"total_points": 0, "completed_points": 0, "total_cards": 0, "completed_cards": 0}

    # Find "Done"-like columns (last column per board) by checking the board of this sprint
    sprint_row = conn.execute("SELECT board_id FROM sprints WHERE id = ?", (sprint_id,)).fetchone()
    board_id = sprint_row["board_id"]
    last_col = conn.execute(
        "SELECT id FROM columns WHERE board_id = ? ORDER BY position DESC LIMIT 1",
        (board_id,),
    ).fetchone()
    done_col_id = last_col["id"] if last_col else None

    total_points = sum(r["story_points"] or 0 for r in rows)
    completed_points = sum(r["story_points"] or 0 for r in rows if r["column_id"] == done_col_id)
    total_cards = len(rows)
    completed_cards = sum(1 for r in rows if r["column_id"] == done_col_id)
    return {
        "total_points": total_points,
        "completed_points": completed_points,
        "total_cards": total_cards,
        "completed_cards": completed_cards,
    }


@router.get("", response_model=list[SprintResponse])
def list_sprints(
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
    board_id: int | None = None,
):
    bid = get_user_board_id(username, conn, board_id)
    rows = conn.execute(
        "SELECT id, name, goal, start_date, end_date, status FROM sprints WHERE board_id = ? ORDER BY id",
        (bid,),
    ).fetchall()
    result = []
    for r in rows:
        stats = _sprint_stats(r["id"], conn)
        result.append(SprintResponse(**dict(r), **stats))
    return result


@router.post("", status_code=201, response_model=SprintResponse)
def create_sprint(
    body: CreateSprintRequest,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
    board_id: int | None = None,
):
    if not body.name.strip():
        raise HTTPException(status_code=422, detail="Sprint name cannot be empty")
    bid = get_user_board_id(username, conn, board_id)
    cur = conn.execute(
        "INSERT INTO sprints (board_id, name, goal, start_date, end_date) VALUES (?, ?, ?, ?, ?)",
        (bid, body.name.strip(), body.goal.strip(), body.start_date, body.end_date),
    )
    conn.commit()
    sid = cur.lastrowid
    return SprintResponse(
        id=sid,
        name=body.name.strip(),
        goal=body.goal.strip(),
        start_date=body.start_date,
        end_date=body.end_date,
        status="planned",
    )


@router.put("/{sprint_id}", response_model=SprintResponse)
def update_sprint(
    sprint_id: int,
    body: UpdateSprintRequest,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    verify_sprint_ownership(sprint_id, username, conn)
    if body.status is not None and body.status not in VALID_STATUSES:
        raise HTTPException(status_code=422, detail=f"Invalid status: {body.status}")
    row = conn.execute(
        "SELECT name, goal, start_date, end_date, status FROM sprints WHERE id = ?",
        (sprint_id,),
    ).fetchone()
    new_name = (body.name.strip() if body.name is not None else row["name"]) or row["name"]
    new_goal = body.goal.strip() if body.goal is not None else row["goal"]
    new_start = body.start_date if body.start_date is not None else row["start_date"]
    new_end = body.end_date if body.end_date is not None else row["end_date"]
    new_status = body.status if body.status is not None else row["status"]
    conn.execute(
        "UPDATE sprints SET name = ?, goal = ?, start_date = ?, end_date = ?, status = ? WHERE id = ?",
        (new_name, new_goal, new_start, new_end, new_status, sprint_id),
    )
    if new_status != row["status"]:
        sprint_board = conn.execute("SELECT board_id FROM sprints WHERE id = ?", (sprint_id,)).fetchone()
        log_activity(conn, sprint_board["board_id"], username, "sprint_status",
                     {"sprint": new_name, "status": new_status}, sprint_id=sprint_id)
    conn.commit()
    stats = _sprint_stats(sprint_id, conn)
    return SprintResponse(
        id=sprint_id, name=new_name, goal=new_goal,
        start_date=new_start, end_date=new_end, status=new_status, **stats
    )


@router.delete("/{sprint_id}")
def delete_sprint(
    sprint_id: int,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    verify_sprint_ownership(sprint_id, username, conn)
    conn.execute("UPDATE cards SET sprint_id = NULL WHERE sprint_id = ?", (sprint_id,))
    conn.execute("DELETE FROM sprints WHERE id = ?", (sprint_id,))
    conn.commit()
    return {"ok": True}


@router.get("/velocity")
def velocity(
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
    board_id: int | None = None,
):
    """Returns completed sprint velocity data for charting."""
    bid = get_user_board_id(username, conn, board_id)
    rows = conn.execute(
        "SELECT id, name FROM sprints WHERE board_id = ? AND status = 'completed' ORDER BY id",
        (bid,),
    ).fetchall()
    result = []
    for r in rows:
        stats = _sprint_stats(r["id"], conn)
        result.append({
            "id": r["id"],
            "name": r["name"],
            "completed_points": stats["completed_points"],
            "total_points": stats["total_points"],
            "completed_cards": stats["completed_cards"],
            "total_cards": stats["total_cards"],
        })
    return result


@router.get("/{sprint_id}/burndown")
def burndown(
    sprint_id: int,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    verify_sprint_ownership(sprint_id, username, conn)
    sprint = conn.execute(
        "SELECT start_date, end_date, board_id FROM sprints WHERE id = ?", (sprint_id,)
    ).fetchone()

    stats = _sprint_stats(sprint_id, conn)
    total = stats["total_points"] or stats["total_cards"]
    completed = stats["completed_points"] or stats["completed_cards"]
    use_points = stats["total_points"] > 0

    # Build ideal burndown line
    start = sprint["start_date"]
    end = sprint["end_date"]
    if not start or not end:
        return {"use_points": use_points, "total": total, "completed": completed, "ideal": [], "actual": []}

    try:
        d_start = date.fromisoformat(start)
        d_end = date.fromisoformat(end)
    except ValueError:
        return {"use_points": use_points, "total": total, "completed": completed, "ideal": [], "actual": []}

    days = max(1, (d_end - d_start).days)
    today = date.today()
    ideal = []
    actual = []
    for i in range(days + 1):
        d = d_start + timedelta(days=i)
        remaining = round(total * (1 - i / days), 1)
        ideal.append({"date": d.isoformat(), "remaining": remaining})
        if d <= today:
            actual_remaining = round(total - completed * (i / days), 1) if d < today else total - completed
            actual.append({"date": d.isoformat(), "remaining": max(0, actual_remaining)})

    return {"use_points": use_points, "total": total, "completed": completed, "ideal": ideal, "actual": actual}


@router.post("/cards/{card_id}/assign")
def assign_sprint(
    card_id: int,
    body: AssignSprintRequest,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    verify_card_belongs_to_user(card_id, username, conn)
    if body.sprint_id is not None:
        verify_sprint_ownership(body.sprint_id, username, conn)
    conn.execute("UPDATE cards SET sprint_id = ? WHERE id = ?", (body.sprint_id, card_id))
    conn.commit()
    return {"ok": True}
