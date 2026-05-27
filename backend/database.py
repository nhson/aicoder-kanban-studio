import os
import sqlite3
from pathlib import Path

DEFAULT_COLUMNS = ["Backlog", "Discovery", "In Progress", "Review", "Done"]


def get_db_path() -> str:
    return os.getenv("DB_PATH", "/data/db.sqlite")


def get_connection(path: str | None = None) -> sqlite3.Connection:
    conn = sqlite3.connect(path or get_db_path(), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_schema(conn: sqlite3.Connection) -> None:
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS users (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            username      TEXT UNIQUE NOT NULL,
            password_hash TEXT
        );
        CREATE TABLE IF NOT EXISTS boards (
            id      INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            name    TEXT NOT NULL DEFAULT 'My Board'
        );
        CREATE TABLE IF NOT EXISTS columns (
            id       INTEGER PRIMARY KEY AUTOINCREMENT,
            board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
            title    TEXT NOT NULL,
            position INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS cards (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            column_id   INTEGER NOT NULL REFERENCES columns(id) ON DELETE CASCADE,
            title       TEXT NOT NULL,
            details     TEXT NOT NULL DEFAULT '',
            position    INTEGER NOT NULL,
            priority    TEXT NOT NULL DEFAULT 'none',
            due_date    TEXT,
            story_points INTEGER
        );
        CREATE TABLE IF NOT EXISTS labels (
            id       INTEGER PRIMARY KEY AUTOINCREMENT,
            board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
            name     TEXT NOT NULL,
            color    TEXT NOT NULL DEFAULT '#888888'
        );
        CREATE TABLE IF NOT EXISTS card_labels (
            card_id  INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
            label_id INTEGER NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
            PRIMARY KEY (card_id, label_id)
        );
        CREATE TABLE IF NOT EXISTS checklist_items (
            id       INTEGER PRIMARY KEY AUTOINCREMENT,
            card_id  INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
            text     TEXT NOT NULL,
            done     INTEGER NOT NULL DEFAULT 0,
            position INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS card_comments (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            card_id    INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
            author     TEXT NOT NULL,
            text       TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE TABLE IF NOT EXISTS sprints (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            board_id   INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
            name       TEXT NOT NULL,
            goal       TEXT NOT NULL DEFAULT '',
            start_date TEXT,
            end_date   TEXT,
            status     TEXT NOT NULL DEFAULT 'planned'
        );
        CREATE TABLE IF NOT EXISTS card_activity (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            board_id   INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
            card_id    INTEGER REFERENCES cards(id) ON DELETE SET NULL,
            sprint_id  INTEGER REFERENCES sprints(id) ON DELETE SET NULL,
            actor      TEXT NOT NULL,
            action     TEXT NOT NULL,
            details    TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
    """)
    # Migrations for existing schemas
    user_cols = [row[1] for row in conn.execute("PRAGMA table_info(users)").fetchall()]
    if "password_hash" not in user_cols:
        conn.execute("ALTER TABLE users ADD COLUMN password_hash TEXT")
    if "display_name" not in user_cols:
        conn.execute("ALTER TABLE users ADD COLUMN display_name TEXT")
    card_cols = [row[1] for row in conn.execute("PRAGMA table_info(cards)").fetchall()]
    if "priority" not in card_cols:
        conn.execute("ALTER TABLE cards ADD COLUMN priority TEXT NOT NULL DEFAULT 'none'")
    if "due_date" not in card_cols:
        conn.execute("ALTER TABLE cards ADD COLUMN due_date TEXT")
    if "story_points" not in card_cols:
        conn.execute("ALTER TABLE cards ADD COLUMN story_points INTEGER")
    if "assignee" not in card_cols:
        conn.execute("ALTER TABLE cards ADD COLUMN assignee TEXT")
    if "sprint_id" not in card_cols:
        conn.execute("ALTER TABLE cards ADD COLUMN sprint_id INTEGER REFERENCES sprints(id) ON DELETE SET NULL")
    col_cols = [row[1] for row in conn.execute("PRAGMA table_info(columns)").fetchall()]
    if "wip_limit" not in col_cols:
        conn.execute("ALTER TABLE columns ADD COLUMN wip_limit INTEGER")
    conn.commit()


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


def create_default_board(user_id: int, conn: sqlite3.Connection, name: str = "My Board") -> int:
    cur = conn.execute("INSERT INTO boards (user_id, name) VALUES (?, ?)", (user_id, name))
    board_id = cur.lastrowid
    for i, title in enumerate(DEFAULT_COLUMNS):
        conn.execute(
            "INSERT INTO columns (board_id, title, position) VALUES (?, ?, ?)",
            (board_id, title, i),
        )
    return board_id


def seed_user(username: str, conn: sqlite3.Connection) -> None:
    conn.execute("INSERT OR IGNORE INTO users (username) VALUES (?)", (username,))
    user = conn.execute("SELECT id FROM users WHERE username = ?", (username,)).fetchone()
    board = conn.execute("SELECT id FROM boards WHERE user_id = ?", (user["id"],)).fetchone()
    if board:
        conn.commit()
        return
    create_default_board(user["id"], conn)
    conn.commit()
