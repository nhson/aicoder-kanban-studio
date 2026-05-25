# Changelog

## Parts 2-4 — Docker, Frontend Serve, Auth

### Part 2: Scaffolding

- Added `backend/main.py` with FastAPI, `GET /api/health` and a temporary `GET /` Hello World route
- Added `backend/pyproject.toml` using `uv` as the package manager
- Added `backend/test_main.py` with pytest tests for both endpoints
- Added `Dockerfile` using `ghcr.io/astral-sh/uv:python3.12-bookworm-slim`
- Added `docker-compose.yml` mapping port 8000 and loading `.env`
- Added `scripts/start.sh`, `stop.sh` (Mac/Linux) and `start.bat`, `stop.bat` (Windows)
- Added `.env.example` as a template for required environment variables
- Fixed `.env` key name from `OPENROUTER-API-KEY` (hyphen, invalid) to `OPENROUTER_API_KEY` (underscore)

### Part 3: Static Frontend

- Configured `frontend/next.config.ts` with `output: "export"` for static site generation
- Updated `Dockerfile` to a multi-stage build: Node stage builds and tests the frontend, Python stage serves it
- Frontend unit tests (`npm test`) now run inside the Docker build — build fails if tests fail
- Replaced the Hello World route in `backend/main.py` with `StaticFiles` serving the Next.js `out/` directory
- API routes (`/api/*`) are defined before the static file mount and always take precedence
- Static file mount is conditional — skipped if the `static/` directory does not exist, so backend tests can run without a frontend build

### Part 4: Auth

- Added `pyjwt` dependency to `backend/pyproject.toml`
- Added `POST /api/auth/login` — verifies hardcoded credentials (`user` / `password`), returns a 24-hour JWT in an `HttpOnly` cookie
- Added `POST /api/auth/logout` — clears the session cookie
- Added `GET /api/auth/me` — returns `{"username": "user"}` if the session cookie is valid, 401 otherwise
- Added `get_current_user` FastAPI dependency for use on protected routes in future parts
- Added `SECRET_KEY` environment variable (defaults to a short dev value; production should set a 32+ character random string)
- Created `frontend/src/components/LoginPage.tsx` — styled login form matching the project color scheme
- Updated `frontend/src/app/page.tsx` to a client component that checks `/api/auth/me` on load and gates the board behind login
- Added Sign out button to `KanbanBoard.tsx` header; logout calls `POST /api/auth/logout` and returns to the login form
- Added `frontend/src/components/LoginPage.test.tsx` with 4 unit tests (render, failed login error, successful login callback, network error)
- Session persists across page refreshes via the `HttpOnly` cookie

### Bug Fixes

**Kanban drag-and-drop: column highlight unreliable**
- Root cause: `KanbanColumn` derived `isOver` from `useDroppable`, which is only `true` when the pointer is over the column background — not when it is over a card inside the column. Card droppables win the collision detection, leaving `isOver` false even when visually inside the column.
- Fix: Added `onDragOver` handler in `KanbanBoard` that tracks which column the dragged item is currently over (by resolving the hovered card or column ID back to its parent column). This `overColumnId` is passed as a prop to `KanbanColumn`, replacing the unreliable `useDroppable` `isOver`.

**Kanban drag-and-drop: cards cannot be dropped into empty columns (partially fixed)**
- Root cause: `closestCorners` measures corner-to-corner distances between the dragged card and every droppable. For empty non-first columns, cards in neighboring columns are geometrically closer, so they win the collision and the empty column is never selected as the drop target.
- Fix: Replaced `closestCorners` with a custom collision detection strategy — `pointerWithin` first (pointer physically inside a droppable), preferring cards over columns when both are hit, falling back to `closestCenter`. This ensures any column the pointer is inside is always considered a valid target regardless of neighboring card positions.

---

## Known Bugs

**Drag-and-drop: intermittent drop failures**
- Dropping a card into certain positions (particularly near column edges or between cards) occasionally fails to register the correct target. The card snaps back to its original position.
- Believed to be a remaining edge case in the custom collision detection strategy. Full reproduction steps to be captured during Playwright UAT.
- Planned fix: revisit collision detection or adopt dnd-kit's official Kanban example strategy after UAT confirms the exact failure conditions.

**Drag-and-drop: column highlight still inconsistent in some cases**
- The yellow ring on the target column does not always appear during fast drags or when the pointer moves quickly between columns.
- Root cause: `onDragOver` fires at the browser's pointer event rate; rapid movement can outpace the event and leave `overColumnId` stale for a frame.
- No functional impact — cards still land in the correct column. Visual fix deferred to post-UAT.
