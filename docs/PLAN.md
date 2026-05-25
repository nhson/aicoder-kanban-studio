# Project Management App - Build Plan

## Part 1: Plan (complete)

- [x] Explore existing frontend code
- [x] Enrich this document with detailed substeps and success criteria
- [x] Create `frontend/AGENTS.md` describing existing frontend code
- [x] User approval of plan

---

## Part 2: Scaffolding

Set up Docker infrastructure, FastAPI backend, and start/stop scripts. Confirm "hello world" works end-to-end.

### Steps
- [x] Create `backend/` directory with FastAPI app skeleton (`main.py`, `requirements.txt` or `pyproject.toml`)
- [x] Configure `uv` as the Python package manager (add `pyproject.toml` with uv tooling)
- [x] Add a `GET /api/health` endpoint returning `{"status": "ok"}`
- [x] Add a `GET /` route that serves a static `Hello World` HTML page (temporary)
- [x] Write `Dockerfile` at project root: installs uv, installs Python deps, copies backend, exposes port 8000
- [x] Write `docker-compose.yml` for local development (bind mounts, env file, port mapping)
- [x] Write `scripts/start.sh` (Mac/Linux) and `scripts/start.bat` (Windows) to `docker compose up --build`
- [x] Write `scripts/stop.sh` and `scripts/stop.bat` to `docker compose down`
- [x] Verify container builds and starts without errors
- [x] Verify `GET /` returns Hello World HTML in browser
- [x] Verify `GET /api/health` returns `{"status": "ok"}` in browser/curl

### Tests
- `curl http://localhost:8000/` returns 200 with HTML body
- `curl http://localhost:8000/api/health` returns `{"status": "ok"}`

### Success Criteria
- `scripts/start.sh` builds and starts the container without errors
- Browser shows "Hello World" at `http://localhost:8000`
- Health endpoint is reachable and returns expected JSON
- `scripts/stop.sh` cleanly shuts down the container

---

## Part 3: Add in Frontend

Build and serve the NextJS app as static files via FastAPI. Kanban board visible at `/`.

### Steps
- [x] Add `frontend/` build step to `Dockerfile`: install Node deps, run `next build`, copy `out/` to backend static dir
- [x] Configure `next.config.ts` for static export (`output: 'export'`)
- [x] Configure FastAPI to serve static files from the `out/` directory at `/`
- [x] Ensure `GET /` serves `index.html` from the static build
- [x] Ensure `GET /api/*` routes still resolve before the static file catch-all
- [x] Write backend unit tests for static file serving (routes exist, correct content-type)
- [x] Write integration test: build container, hit `/`, verify HTML contains Kanban board marker
- [x] Run existing frontend unit tests (`npm test`) in CI/Dockerfile and confirm they pass

### Tests
- `GET /` returns 200 with HTML referencing the Kanban app
- `GET /api/health` still returns `{"status": "ok"}`
- All existing Vitest unit tests pass
- All existing Playwright E2E tests pass against the served build *(deferred to Playwright UAT session)*

### Success Criteria
- Browser shows the full Kanban board at `http://localhost:8000`
- No regressions in existing frontend functionality (drag-drop, add/delete card, rename column)
- Backend API routes take precedence over static file serving

---

## Part 4: Fake User Sign-In

Gate the Kanban board behind a login page with hardcoded credentials (`user` / `password`).

### Steps
- [x] Add a `POST /api/auth/login` endpoint accepting `{username, password}`, returning a session token (simple JWT or signed cookie) on success, 401 on failure
- [x] Add a `POST /api/auth/logout` endpoint that invalidates the session
- [x] Add auth middleware that protects non-`/api/auth` API routes (returns 401 if no valid session)
- [x] Create `LoginPage` component in frontend (`src/components/LoginPage.tsx`)
- [x] Add client-side auth state: if no session cookie/token, render `LoginPage`; otherwise render `KanbanBoard`
- [x] Add a logout button visible on the Kanban board
- [x] Write backend unit tests for login (valid creds, invalid creds, logout)
- [x] Write frontend unit tests for `LoginPage` component
- [x] Add `SECRET_KEY` environment variable (defaults to dev value; `.env.example` updated)
- [ ] Write E2E test: visit `/`, redirected to login, enter credentials, see board, log out, see login again *(deferred to Playwright UAT session)*

### Tests
- `POST /api/auth/login` with correct credentials returns session token
- `POST /api/auth/login` with wrong credentials returns 401
- `GET /api/board` without auth returns 401
- Frontend shows login form when unauthenticated
- Frontend shows board and logout button when authenticated
- Logout clears session and returns to login form

### Success Criteria
- Visiting `http://localhost:8000` without being logged in shows the login form
- Logging in with `user` / `password` shows the Kanban board
- Any other credentials show an error message
- Logging out returns to the login form
- Refreshing the page while logged in stays logged in (session persists)

---

## Bugfixes (between Parts 4 and 5)

- [x] **Drag-and-drop: column highlight unreliable** — `isOver` from `useDroppable` was only `true` when the pointer was over the column background, not over cards inside it. Fixed by tracking `overColumnId` via `onDragOver` in `KanbanBoard` and passing it as a prop to `KanbanColumn`.
- [x] **Drag-and-drop: cards could not be dropped into empty columns** — `closestCorners` collision detection picked geometrically closer cards from neighbouring columns over an empty column. Fixed by replacing `closestCorners` with a custom strategy: `pointerWithin` first (cards preferred over columns), falling back to `closestCenter`.
- Known remaining issue: intermittent drop failures and highlight lag on fast drags — to be confirmed and addressed during Playwright UAT. See `docs/changelogs.md` for details.

---

## Part 5: Database Modeling

Design and document the SQLite schema. Get sign-off before implementing.

### Steps
- [x] Draft `docs/DATABASE.md` with proposed schema (tables, columns, types, relationships)
- [x] Schema must support: multiple users (future-proof), one board per user (MVP), columns with order, cards with order within column, card title and details
- [x] Define schema as SQLite `CREATE TABLE` statements
- [x] Document migration strategy (create-if-not-exists for MVP)
- [x] Get user approval of schema

### Proposed Schema (subject to approval)
```sql
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL
);

CREATE TABLE boards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  name TEXT NOT NULL DEFAULT 'My Board'
);

CREATE TABLE columns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  board_id INTEGER NOT NULL REFERENCES boards(id),
  title TEXT NOT NULL,
  position INTEGER NOT NULL
);

CREATE TABLE cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  column_id INTEGER NOT NULL REFERENCES columns(id),
  title TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL
);
```

### Tests
- N/A at this stage (schema only, no implementation)

### Success Criteria
- `docs/DATABASE.md` documents the schema and rationale
- User has approved the schema before Part 6 begins

---

## Part 6: Backend API

Add CRUD API routes for the Kanban board. Database is created on startup if it doesn't exist.

### Steps
- [x] Add database init code: create SQLite file and run schema migrations on app startup
- [x] Seed default board (5 columns: Backlog, Discovery, In Progress, Review, Done) on first login for a new user
- [x] Add `GET /api/board` - returns full board state (columns and cards with positions) for the logged-in user
- [x] Add `PUT /api/board/columns/{id}` - rename a column
- [x] Add `POST /api/board/cards` - create a new card in a column
- [x] Add `PUT /api/board/cards/{id}` - update a card's title/details
- [x] Add `DELETE /api/board/cards/{id}` - delete a card
- [x] Add `PUT /api/board/cards/{id}/move` - move a card to a different column and/or position
- [x] Write comprehensive backend unit tests for every route (success and error cases)
- [x] Write integration tests against real SQLite DB (not mocked)

### Tests
- `GET /api/board` returns correct board structure with columns and cards
- `PUT /api/board/columns/{id}` persists column rename
- `POST /api/board/cards` adds card and returns it with id
- `PUT /api/board/cards/{id}` persists card edits
- `DELETE /api/board/cards/{id}` removes card from board
- `PUT /api/board/cards/{id}/move` correctly reorders cards across and within columns
- All routes return 401 without valid auth
- All routes return 404 for non-existent resources belonging to the user

### Success Criteria
- All API routes work correctly via curl/http client
- Tests use real SQLite (no mocking)
- Database file is created on first run if it doesn't exist
- Data persists across container restarts (via Docker volume or bind mount)

---

## Part 7: Frontend + Backend Integration

Replace in-memory frontend state with real API calls. Kanban is now fully persistent.

### Steps
- [x] Create `src/lib/api.ts` with typed fetch wrappers for all board API routes
- [x] Update `KanbanBoard.tsx` to load board state from `GET /api/board` on mount
- [x] Update `handleRenameColumn` to call `PUT /api/board/columns/{id}`
- [x] Update `handleAddCard` to call `POST /api/board/cards`
- [x] Update card edit (title/details) to call `PUT /api/board/cards/{id}`
- [x] Update `handleDeleteCard` to call `DELETE /api/board/cards/{id}`
- [x] Update `handleDragEnd` to call `PUT /api/board/cards/{id}/move`
- [x] Add loading state while board data is fetched
- [x] Add error handling for failed API calls (show error message, don't silently fail)
- [x] Update frontend unit tests to mock `api.ts` calls
- [ ] Write E2E tests: create card, reload page, card still exists; drag card, reload, position persists *(deferred to Playwright UAT session)*

### Tests
- Board loads from API on page load
- Adding a card persists after page reload
- Moving a card persists after page reload
- Renaming a column persists after page reload
- Deleting a card removes it after page reload
- Network error shows a visible error message

### Success Criteria
- All Kanban operations are fully persistent via the API
- Refreshing the browser shows the same board state
- All existing E2E tests pass against the live API
- No regressions in drag-drop, rename, add, delete

---

## Part 8: AI Connectivity

Verify OpenRouter API connectivity from the backend.

### Steps
- [x] Add `OPENROUTER_API_KEY` to `.env` and document in `.env.example`
- [x] Add `GET /api/ai/ping` endpoint that sends "What is 2+2?" to OpenRouter using model `openai/gpt-oss-120b`
- [x] Return the AI's response as plain text
- [x] Write backend test that calls the real OpenRouter API and verifies a numeric answer is returned
- [x] Confirm API key is loaded from environment variable (not hardcoded)

### Tests
- `GET /api/ai/ping` returns a 200 response containing "4" (or equivalent)

### Success Criteria
- Backend can reach OpenRouter and receive a response
- API key is passed via environment variable
- The endpoint is removed or gated before Part 10 (it's only a diagnostic)

---

## Part 9: AI Board Understanding + Structured Outputs

Extend the AI call to include the full board state and conversation history. AI responds with structured output that can optionally modify the board.

### Steps
- [x] Define a Pydantic response schema for AI output: `{ "reply": str, "board_update": BoardData | None }`
- [x] Add `POST /api/chat` endpoint accepting `{ "message": str, "history": [{"role": str, "content": str}] }`
- [x] Build the system prompt: include full board JSON, explain the AI can optionally return a board update
- [x] Call OpenRouter with structured output schema enforced
- [x] If `board_update` is present, apply the changes to the database
- [x] Return `{ "reply": str, "board_updated": bool }` to the frontend
- [x] Write backend tests: AI replies to a message, AI creates a card when asked, AI moves a card when asked
- [x] Test with real OpenRouter calls (integration tests)

### Tests
- `POST /api/chat` with a general message returns a text reply with no board update
- `POST /api/chat` with "create a card called Test in Backlog" creates the card in the DB
- `POST /api/chat` with "move Test to Done" moves the card in the DB
- Conversation history is passed correctly (multi-turn context works)
- Malformed AI response is handled gracefully (no crash)

### Success Criteria
- AI can read and understand the current board state
- AI can create, edit, move, and delete cards via structured output
- Multi-turn conversation context is preserved
- Board changes made by AI are immediately reflected in the database

---

## Part 10: AI Chat UI

Add a chat widget that lets users talk to the AI and see board updates reflected live. Initially implemented as a sidebar, later replaced by the floating widget (see Enhancement below).

### Steps
- [x] Create chat component with message history, input, send button, and loading state
- [x] On send, call `POST /api/chat` with the message and conversation history
- [x] Display AI reply in the chat thread
- [x] If `board_updated: true` in response, re-fetch the board from `GET /api/board` and update state
- [x] Show "Thinking..." indicator while waiting for AI response
- [x] Style using the project color scheme (accent yellow, blue primary, etc.)
- [x] Write frontend unit tests for chat component (send message, display reply, loading state, board update callback)
- [x] **Superseded by Enhancement:** sidebar layout replaced with floating widget (`AIChatWidget.tsx`)
- [ ] Write E2E test: open chat widget (FAB), ask AI to create a card, verify card appears on board *(deferred to Playwright UAT session)*

### Tests
- Typing a message and submitting shows the message in the chat thread
- AI reply appears after the loading state
- If the AI updates the board, cards/columns change without a manual reload
- Closing and reopening the widget preserves conversation history (within the session)

### Success Criteria
- Chat widget is visually polished and matches the color scheme
- Users can have a natural multi-turn conversation with the AI
- AI-driven board changes appear immediately on the board
- No regressions in manual drag-drop or card editing

---

## Enhancement: AI Chat Floating UI

Replace the sidebar panel with a floating chat widget — consistent with modern AI assistant UIs (ChatGPT, Claude, Intercom). The board always occupies full width; the chat floats as an overlay.

### Motivation
The sidebar layout reserves horizontal space and competes with the Kanban columns. A floating widget keeps the board fully visible at all times and matches user expectations for AI assistants.

### Steps
- [x] Remove sidebar flex layout from `KanbanBoard.tsx` (board is always full width)
- [x] Remove the "AI" toggle button from the header
- [x] Add a floating action button (FAB) fixed to the bottom-right corner: circular, accent yellow, chat bubble icon
- [x] Rename `AIChatSidebar.tsx` → `AIChatWidget.tsx`; change layout to a fixed floating panel (bottom-right, above FAB)
- [x] Floating panel dimensions: ~380px wide, ~520px tall, with `fixed bottom-20 right-6` positioning
- [x] Panel opens/closes via FAB click; animate with CSS transition (scale + opacity)
- [x] Component stays mounted when closed to preserve conversation history within the session
- [x] Add a close button (×) inside the panel header
- [x] Update frontend unit tests: update component import and test the FAB open/close behavior
- [x] Remove the old AI toggle button test if present

### Tests
- FAB is visible on the board at all times
- Clicking FAB opens the chat panel
- Clicking FAB again (or × button) closes the panel
- Conversation history is preserved when panel is closed and reopened
- Board columns occupy full width whether panel is open or closed
- AI-driven board changes still appear immediately on the board

### Success Criteria
- Chat widget floats over the board without affecting layout
- Board is always full width (5 columns visible at once)
- FAB is accessible and visually consistent with the color scheme
- All existing chat functionality (send, receive, board update) works unchanged
- No regressions in drag-drop or card editing
