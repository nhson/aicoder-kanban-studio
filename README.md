# Kanban Studio

A single-board Kanban app with an AI assistant. Built with Next.js, FastAPI, SQLite, and OpenRouter — all running in a single Docker container.

## Features

- Kanban board with drag-and-drop cards across five columns
- Rename columns and add, edit, delete cards
- Persistent storage via SQLite
- AI chat widget (floating, bottom-right) — ask the AI to create, move, or edit cards
- Session-based authentication

## Prerequisites

- Docker Desktop
- An [OpenRouter](https://openrouter.ai) API key

## Setup

```bash
cp .env.example .env
```

Edit `.env`:

```
OPENROUTER_API_KEY=your_key_here
SECRET_KEY=change-this-to-a-random-secret
```

## Running

**Mac / Linux**

```bash
./scripts/start.sh   # build and start
./scripts/stop.sh    # stop
```

**Windows**

```bat
scripts\start.bat
scripts\stop.bat
```

The app is available at `http://localhost:8000`.

Login credentials: `user` / `password`

## Tech stack

| Layer     | Technology                        |
|-----------|-----------------------------------|
| Frontend  | Next.js 15 (static export)        |
| Backend   | Python 3.12, FastAPI              |
| Database  | SQLite via Python `sqlite3`       |
| AI        | OpenRouter — `openai/gpt-oss-120b`|
| Container | Docker, served on port 8000       |

## Development

Frontend unit tests (from `frontend/`):

```bash
npm test
```

Backend unit tests (from `backend/`):

```bash
uv run pytest
```

Backend tests that call OpenRouter require `OPENROUTER_API_KEY` to be set in the environment; they are skipped automatically otherwise.
