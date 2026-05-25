# Database Design

## Technology

SQLite via Python's built-in `sqlite3` module. The database file is created automatically on first run if it does not exist. No external database server required.

## Schema

```sql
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
```

## Design Decisions

**users** — stores usernames only, no passwords. For the MVP the credentials are hardcoded in the backend; the table exists to future-proof multi-user support without a schema migration.

**boards** — one row per user for the MVP. The `user_id` foreign key means adding a second board per user later requires no schema change.

**columns** — `position` is a zero-based integer that determines display order. The five default columns (Backlog, Discovery, In Progress, Review, Done) are seeded on first login.

**cards** — `position` is a zero-based integer within the parent column. Moving a card updates its `column_id` and `position`; sibling positions are renumbered in the same transaction.

**Foreign keys** — SQLite foreign key enforcement is off by default. Each connection enables it with `PRAGMA foreign_keys = ON`.

## Migration Strategy

For the MVP there is a single migration: create all tables with `CREATE TABLE IF NOT EXISTS` on app startup. If the file already exists and the tables are present, the statements are no-ops.

No migration framework is used. If the schema needs to change in a future part, an `ALTER TABLE` statement will be added to the startup sequence.

## Database File Location

The file is stored at `/data/db.sqlite` inside the container. A Docker bind mount or named volume maps this to the host so data survives container restarts.

```yaml
# docker-compose.yml addition (Part 6)
volumes:
  - ./data:/data
```
