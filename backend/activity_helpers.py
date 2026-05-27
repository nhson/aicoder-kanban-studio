import json
import sqlite3


def log_activity(
    conn: sqlite3.Connection,
    board_id: int,
    actor: str,
    action: str,
    details: dict,
    card_id: int | None = None,
    sprint_id: int | None = None,
) -> None:
    conn.execute(
        "INSERT INTO card_activity (board_id, card_id, sprint_id, actor, action, details) VALUES (?, ?, ?, ?, ?, ?)",
        (board_id, card_id, sprint_id, actor, action, json.dumps(details)),
    )
