import os
import sqlite3
from pathlib import Path

DEFAULT_COLUMNS = ["Backlog", "Discovery", "In Progress", "Review", "Done"]


def get_db_path() -> str:
    return os.getenv("DB_PATH", "/data/db.sqlite")


def get_connection(path: str | None = None) -> sqlite3.Connection:
    conn = sqlite3.connect(path or get_db_path())
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_schema(conn: sqlite3.Connection) -> None:
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS users (
            id       INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL
        );
        CREATE TABLE IF NOT EXISTS boards (
            id      INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL REFERENCES users(id),
            name    TEXT NOT NULL DEFAULT 'My Board'
        );
        CREATE TABLE IF NOT EXISTS columns (
            id       INTEGER PRIMARY KEY AUTOINCREMENT,
            board_id INTEGER NOT NULL REFERENCES boards(id),
            title    TEXT NOT NULL,
            position INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS cards (
            id        INTEGER PRIMARY KEY AUTOINCREMENT,
            column_id INTEGER NOT NULL REFERENCES columns(id),
            title     TEXT NOT NULL,
            details   TEXT NOT NULL DEFAULT '',
            position  INTEGER NOT NULL
        );
    """)


def init_db() -> None:
    path = get_db_path()
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    conn = get_connection(path)
    init_schema(conn)
    conn.close()


def db_conn():
    conn = get_connection()
    try:
        yield conn
    finally:
        conn.close()


def seed_user(username: str, conn: sqlite3.Connection) -> None:
    conn.execute("INSERT OR IGNORE INTO users (username) VALUES (?)", (username,))
    user = conn.execute("SELECT id FROM users WHERE username = ?", (username,)).fetchone()
    board = conn.execute("SELECT id FROM boards WHERE user_id = ?", (user["id"],)).fetchone()
    if board:
        conn.commit()
        return
    cur = conn.execute("INSERT INTO boards (user_id) VALUES (?)", (user["id"],))
    board_id = cur.lastrowid
    for i, title in enumerate(DEFAULT_COLUMNS):
        conn.execute(
            "INSERT INTO columns (board_id, title, position) VALUES (?, ?, ?)",
            (board_id, title, i),
        )
    conn.commit()
