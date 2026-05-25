# Code Review — Kanban Studio MVP

**Date:** 2026-05-26
**Branch:** main @ b9ce6c0
**Scope:** Full-stack review of backend (FastAPI/SQLite), frontend (Next.js/React 19), tests, Docker packaging, and configuration.
**Mode:** Read-only review. No code changes performed.

---

## 1. Summary

The MVP is in good shape: small, readable, and aligned with the stated business requirements. The codebase honors the project's "keep it simple, no over-engineering" rule, with clean separation between backend route handlers and helpers, and idiomatic React/Next.js on the frontend. Tests cover the main happy paths and several edge cases.

There are, however, a handful of correctness issues, security concerns, and minor quality items that should be addressed before this leaves a local sandbox. The most important findings are:

- **Critical-ish:** `seed_user` only runs on login, but `get_current_user` accepts a valid JWT without checking the user exists — a token signed before the user row is wiped from disk will pass auth but every board query then 404s. (Edge case in MVP, but easy to fix.)
- **Security:** Session cookie is not `Secure`; `SECRET_KEY` defaults to a known string; CSRF protection is absent on state-changing endpoints; `samesite="lax"` is acceptable but `httponly` only protects against XSS, not CSRF.
- **AI chat:** `httpx.post` is a blocking sync call inside an async FastAPI app — it blocks the event loop for up to 60s per request. Errors during AI op application are silently swallowed (`except Exception: pass`).
- **Race conditions:** No DB transaction wrapping for multi-statement operations (`delete_card`, `move_card`, `apply_operation`) — a process crash mid-operation can leave the board in an inconsistent state.
- **Frontend:** Drag-and-drop optimistically updates state *before* the API call; if the API call fails the UI doesn't roll back. Same for column rename (debounced).

Detail follows.

---

## 2. Backend ([backend/main.py](backend/main.py), [backend/database.py](backend/database.py))

### 2.1 Correctness

#### [main.py:37-44](backend/main.py#L37-L44) — `get_current_user` trusts JWT without verifying user existence
The JWT `sub` claim is returned as-is. There's no check that the user row still exists in the DB. If the data volume is wiped while a cookie remains, every downstream call returns 404 ("Board not found") rather than 401 ("re-authenticate"), which is confusing UX. Cost to fix is one extra SELECT or a clearer error path.

#### [main.py:325-336](backend/main.py#L325-L336) — `seed_user` on every login is fine, but logic is slightly awkward
Seeding on login (rather than on first user creation/admin bootstrap) means we always issue a token even if seeding silently fails for some non-IntegrityError reason. Not a bug today since the hardcoded `"user"`/`"password"` check happens first, but it conflates auth with provisioning.

#### [main.py:200-233](backend/main.py#L200-L233) — `_do_move_card` lacks position bounds validation
`tgt_pos` is taken verbatim from the request. A client can pass `position: 99999` and create gaps in the position sequence (or `position: -5` and break ordering invariants). Pydantic models (`MoveCardRequest`, `MoveCardOp`) declare `position: int` with no `ge=0` and no upper bound. The SQL `UPDATE … position = ?` will happily store nonsense.

Recommended: clamp `tgt_pos` to `[0, count_of_cards_in_target_column]` (or `count_in_target_column - 1` for same-column moves), or add Pydantic validators.

#### [main.py:508-516](backend/main.py#L508-L516) — Silent exception swallowing in AI op application
```python
for op in ai_resp.board_update.operations:
    try:
        apply_operation(op, board_id, conn)
        board_updated = True
    except Exception:
        pass
```
- A bare `except Exception` here hides legitimate bugs (`KeyError`, `sqlite3.IntegrityError`, etc.).
- `board_updated` is set to True even if only one op in a batch succeeded — the rest are silently dropped. The user receives the assistant's `reply` claiming success but only a subset of the operations landed.
- AGENTS.md explicitly says: *"When hitting issues, always identify root cause before trying a fix. Do not guess."* — swallowing exceptions silently is the opposite of this.

Recommended: log the exception (even just `print()` for MVP) and either return a partial-success indicator in the response, or wrap the whole batch in a transaction so it's all-or-nothing.

#### [main.py:455-470](backend/main.py#L455-L470), [main.py:473-518](backend/main.py#L473-L518) — Blocking `httpx.post` inside async FastAPI
FastAPI route handlers `ai_ping` and `chat` are declared as sync `def`, so FastAPI runs them on a threadpool — that's correct usage and *not* an event-loop-blocker. **However**, this means concurrent AI requests are bounded by `anyio`'s default threadpool size (~40 threads). For a single-user MVP that's fine, but it's worth noting that switching either to `async def` *without* swapping to `httpx.AsyncClient` would block the loop and freeze every other request for up to 60s.

Status: not a bug today; flag for future awareness.

#### [main.py:330](backend/main.py#L330) — Hardcoded credentials as designed (per AGENTS.md), but no rate limiting
Per the MVP scope this is intentional. Worth a comment that production must rotate this and add rate limiting / brute-force protection.

#### [database.py:9](backend/database.py#L9) — `DB_PATH` defaults to `/data/db.sqlite`, which only exists in Docker
Running backend tests locally outside Docker would attempt to create `/data/...`. Tests override via `monkeypatch.setenv("DB_PATH", ...)` so they pass, but running `uvicorn main:app` locally without exporting `DB_PATH` will fail with a permission error on most systems. The README says "Backend unit tests (from `backend/`): `uv run pytest`" — which works because of the monkeypatch, but ad-hoc local dev outside Docker is mildly hostile.

Recommended: default to a path relative to CWD (e.g., `./data/db.sqlite`) or document that local dev requires `DB_PATH=./db.sqlite`.

#### [database.py:62-76](backend/database.py#L62-L76) — `seed_user` is not race-safe
Concurrent first-time logins (very unlikely in MVP but worth flagging) could create two boards for the same user, since the SELECT/INSERT sequence isn't atomic. Use `INSERT … ON CONFLICT DO NOTHING` and `RETURNING id`, or wrap in `BEGIN IMMEDIATE`.

### 2.2 Transactional integrity

#### `delete_card`, `move_card`, `apply_operation` issue multiple SQL statements without an explicit transaction
SQLite auto-commits per statement in `isolation_level=None`; the default `sqlite3.connect` uses deferred transactions with auto-begin, so technically these run in implicit transactions and the final `conn.commit()` makes them atomic *if the connection survives that long*. But:
- An exception between statements rolls back implicitly only at connection close — meanwhile, the partial state has not been committed yet. So actually OK *if* no commit happens before the failure.
- The bigger risk is in AI batch operations: each `apply_operation` issues several `UPDATE`/`INSERT` calls and the catch-and-pass swallows failures *after* some writes have already been issued in the implicit transaction. Then the outer `conn.commit()` commits the half-applied state.

Recommended: wrap each `apply_operation` call in `BEGIN`/`COMMIT` (or `with conn:` which auto-rolls-back on exception). For multi-op batches, decide on all-or-nothing vs. per-op semantics and make it explicit.

### 2.3 Style & idioms

- [main.py:18](backend/main.py#L18) — `SECRET_KEY = os.getenv("SECRET_KEY", "dev-secret-key")` defaults silently. Cookie auth with a known default is a meaningful footgun if anyone ever deploys this without setting the env var. Suggestion: raise on startup if `SECRET_KEY == "dev-secret-key"` and `ENV != "dev"`.
- [main.py:7](backend/main.py#L7) — `Union` is imported alongside `|` syntax (which Pydantic prefers in `Field(discriminator=...)`). The `Union[…]` here is required for the discriminated union, so this is correct — leave as is.
- [main.py:148-197](backend/main.py#L148-L197) — Good factoring: `get_user_board_id`, `verify_column_ownership`, `verify_card_ownership` are small and composable.
- [main.py:274-302](backend/main.py#L274-L302) — System prompt is sensible. Minor: the prompt instructs to return `board_update: null` if no changes, but the Pydantic schema also allows `{operations: []}` — the model accepts both, which is fine but slightly redundant.
- [main.py:391](backend/main.py#L391) — `create_card` returns a hand-rolled dict with `column_id`/`position` instead of a Pydantic model. Inconsistent with `get_board` (which uses `response_model=BoardResponse`). Define `CardCreatedResponse` and use it for clarity.
- [database.py:30-35](backend/database.py#L30-L35) — `columns` table has no UNIQUE constraint on `(board_id, position)`, and `cards` has none on `(column_id, position)`. The application logic maintains uniqueness, but a DB constraint would be cheap defense against future bugs. Optional — borderline over-engineering for MVP.
- [database.py:38](backend/database.py#L38) — `cards.column_id` references `columns(id)` but there's no `ON DELETE CASCADE`. Today nothing deletes columns, so this is theoretical.

### 2.4 Backend tests ([backend/test_main.py](backend/test_main.py))

Generally good — 27 tests, fixtures are clean, and the live OpenRouter tests are correctly gated by `pytest.mark.skipif(not os.getenv("OPENROUTER_API_KEY"), ...)`.

Gaps:
- No test for `delete_card` followed by `move_card` of a remaining card — would catch off-by-one bugs in position renumbering.
- No test for moving a card to the same position (should be a no-op — `_do_move_card` handles this at line 206-207, but isn't exercised).
- No test that `move_card` with position out of bounds is rejected (because it currently isn't — see 2.1 above).
- `test_chat_malformed_ai_response` monkey-patches `httpx.post`, which is good, but `test_chat_creates_card` and `test_chat_moves_card` rely on the live AI being deterministic enough to follow instructions; flakiness risk. A mocked variant that returns a known JSON payload would give a deterministic regression test.
- No test for the silent-swallow path in `chat` — if the AI returns a malformed op (e.g., `column_id: 99999`), what happens? Should at least assert that `board_updated` reflects partial success accurately.

---

## 3. Frontend ([frontend/src/](frontend/src/))

### 3.1 Correctness

#### [KanbanBoard.tsx:102-121](frontend/src/components/KanbanBoard.tsx#L102-L121) — No optimistic-update rollback on `apiMoveCard` failure
```ts
setBoard({ ...board, columns: newColumns });
// ...
apiMoveCard(...).catch(() => showError("Failed to save card position."));
```
If the API call fails, the user sees an error toast but the card stays in its new (wrong) position locally until next page reload. For a single-user local MVP this is borderline acceptable; explicit rollback or a "Retry" affordance would be safer.

Same pattern in [`handleRenameColumn`](frontend/src/components/KanbanBoard.tsx#L123-L140), [`handleUpdateCard`](frontend/src/components/KanbanBoard.tsx#L167-L183), [`handleDeleteCard`](frontend/src/components/KanbanBoard.tsx#L185-L205).

Note: `handleDeleteCard` is the *opposite* — it awaits the API call before updating local state. This inconsistency is worth flagging: pick one model (optimistic everywhere, or pessimistic everywhere).

#### [KanbanBoard.tsx:134-139](frontend/src/components/KanbanBoard.tsx#L134-L139) — Rename debounce timer leaks on unmount
`renameTimerRef.current` is set with `setTimeout` but is never cleared in a cleanup `useEffect`. If the user types into a column name and then logs out (component unmounts) within 500ms, the pending request still fires after unmount. React will warn about state-updates-on-unmounted-component if the request fails. Minor.

#### [KanbanBoard.tsx:185-205](frontend/src/components/KanbanBoard.tsx#L185-L205) — `handleDeleteCard` doesn't await refresh
After a delete, position numbers in the remaining cards may be stale because the backend renumbers them but the frontend just removes the entry from `cardIds`. Today this works because positions are recomputed from array index on the next `getBoard()` call, but if the local state is ever inspected for `position`, divergence is possible. Acceptable for current code; just note the implicit coupling.

#### [api.ts:49-50](frontend/src/lib/api.ts#L49-L50) — String-slicing IDs is fragile
```ts
const colNum = (columnId: string) => columnId.slice(4); // "col-1" → "1"
const cardNum = (cardId: string) => cardId.slice(5);    // "card-42" → "42"
```
This breaks silently if the prefix scheme ever changes. Use `columnId.replace(/^col-/, "")` (or split-and-pop) for self-documenting code. Tiny nit.

#### [api.ts:39-43](frontend/src/lib/api.ts#L39-L43) — `apiFetch` throws on any non-ok status with no body
```ts
async function apiFetch(path: string, options?: RequestInit): Promise<Response> {
  const res = await fetch(path, options);
  if (!res.ok) throw new Error(String(res.status));
  return res;
}
```
A 401 looks the same as a 500 to callers. The frontend never distinguishes — every error becomes "Failed to …". If the user's session expires while on the board, they'll see error toasts forever instead of being redirected to login. Recommended: on 401, force `setAuthStatus("unauthenticated")` in `page.tsx`.

#### [page.tsx:23](frontend/src/app/page.tsx#L23) — `if (authStatus === "loading") return null;`
Returning `null` means a blank page during initial auth check. Acceptable, but a skeleton or spinner is friendlier. Minor.

#### [kanban.ts:18-72](frontend/src/lib/kanban.ts#L18-L72) — `initialData` is dead code
This static seed data is exported but never imported anywhere in `src/` outside the demo's previous life. It bloats the bundle (slightly) and adds noise. Recommended: delete.

```bash
$ grep -r "initialData" frontend/src
frontend/src/lib/kanban.ts:export const initialData: BoardData = {
```
Confirmed — zero callers.

#### [kanban.ts:164-168](frontend/src/lib/kanban.ts#L164-L168) — `createId` is also dead code
Same as above — `createId` is exported but unused (all real IDs now come from the backend). Delete.

### 3.2 React idioms

- [KanbanBoard.tsx:69](frontend/src/components/KanbanBoard.tsx#L69) — `useMemo` on `board?.cards ?? {}` is unnecessary; the dependency is `board` itself, so memoization is a no-op. Just use `const cardsById = board?.cards ?? {}` directly. Minor.
- [KanbanCard.tsx:33](frontend/src/components/KanbanCard.tsx#L33) — `onUpdate(card.id, editTitle.trim() || card.title, editDetails)` — note `editDetails` is NOT trimmed but `editTitle` is. Inconsistent with `NewCardForm.tsx` which trims both. Pick one.
- [KanbanCard.tsx:32-35](frontend/src/components/KanbanCard.tsx#L32-L35) — Saving an empty/whitespace title silently falls back to the existing title, but the UI doesn't tell the user. Probably fine, but a disabled Save button when title is empty would be clearer.
- [AIChatWidget.tsx:30](frontend/src/components/AIChatWidget.tsx#L30) — `const history = messages;` — captures the current `messages` value, then sends with `[...messages, userMsg]` to UI but `history` (without the user message) to the API. This is correct: the backend appends `body.message` to history. Worth a one-line comment to make this non-obvious detail explicit.
- [AIChatWidget.tsx:36-49](frontend/src/components/AIChatWidget.tsx#L36-L49) — On API failure, the user message stays in the thread but with a generic "Something went wrong" assistant reply. Considered: should retry be possible? For MVP, current behavior is acceptable.

### 3.3 Accessibility

- LoginPage, KanbanCard, NewCardForm all use proper `<label>`/`aria-label` and semantic form elements. Good.
- AIChatWidget's panel uses `<div>` with no `role="dialog"` and no focus trap when opened. Keyboard users can tab out of the panel without it closing. For an MVP fine; flag for future.
- [KanbanColumn.tsx:46-51](frontend/src/components/KanbanColumn.tsx#L46-L51) — Column title `<input>` has no visible "this is editable" affordance until hover/focus. Acceptable design choice; not a bug.
- [KanbanCard.tsx:46-48](frontend/src/components/KanbanCard.tsx#L46-L48) — `{...attributes} {...listeners}` are spread on the whole article. This means clicking *anywhere* on the card starts a drag — including the Edit/Remove buttons. The PointerSensor's `activationConstraint: { distance: 6 }` mitigates this (a click that doesn't move >6px will register as click), so it works in practice. But on touch devices this can feel laggy. Consider isolating drag listeners to a dedicated drag handle for the next iteration.

### 3.4 Frontend tests

- Unit tests stub `fetch` globally — works but is a lot of boilerplate per test. A small helper (`mockApi({ board: ..., createCard: ... })`) would reduce duplication.
- [KanbanBoard.test.tsx:43-72](frontend/src/components/KanbanBoard.test.tsx#L43-L72) — Tests don't validate that the correct request shapes go out — they assert UI state but never inspect `fetch.mock.calls`. Easy to add and catches regressions where the URL/body changes silently.
- No test for the optimistic-rollback-on-failure scenario (which doesn't exist yet — see 3.1).
- Playwright suite is minimal (3 specs). Notably no e2e for login flow, AI chat, or column rename persistence. Given the project is for a course/MVP, this is probably intentional.

---

## 4. Infrastructure & configuration

### 4.1 [Dockerfile](Dockerfile)

- Multi-stage build is clean. `npm ci` then `npm run build` for frontend, then static export copied into FastAPI's static dir. Good.
- [Dockerfile:8](Dockerfile#L8) — `RUN npm test` inside the Docker build. This couples build to test passing, which is correct for CI/CD but can cause confusing "image won't build because tests are flaky" failures. Document this or move to a separate CI stage.
- [Dockerfile:12](Dockerfile#L12) — `python3.12-bookworm-slim` base for backend; good (matches `pyproject.toml`'s `requires-python = ">=3.12"`).
- [Dockerfile:17](Dockerfile#L17) — `uv sync --no-dev` is right for production, but `pytest` is currently a runtime dependency in `pyproject.toml` (see 4.3) so it gets installed anyway. Cleaning that up would slim the image.
- [Dockerfile:22](Dockerfile#L22) — `mkdir -p /data` works, but `/data` is also a volume mount. The mkdir is effectively useless (the volume replaces it). Harmless but misleading.
- No `HEALTHCHECK` defined. Minor.
- No non-root user. The container runs as root by default. For local dev, irrelevant; for any non-local deploy, this is a finding.

### 4.2 [docker-compose.yml](docker-compose.yml)

- Mounts `./data:/data` for SQLite persistence. Good.
- Loads `.env` for `OPENROUTER_API_KEY` and `SECRET_KEY`. Good.
- No `restart: unless-stopped` — if the container crashes, the user has to manually restart. Minor.
- No healthcheck or depends-on. Acceptable for single-service.

### 4.3 [backend/pyproject.toml](backend/pyproject.toml)

- `pytest` and `pytest-asyncio` are listed as runtime `dependencies`, not `[dependency-groups.dev]` or `[project.optional-dependencies].dev`. They get installed into the production image. Recommended: move them out of `dependencies`.
- Versions are pinned with `>=`, which is fine. `uv.lock` is the source of truth for reproducibility.

### 4.4 Scripts ([scripts/](scripts/))

- start/stop scripts are 3 lines each, just wrap `docker compose`. Minimal and correct. Note the Mac/Linux `.sh` files use `#!/bin/sh` (POSIX) and `$(dirname "$0")/..`, which is portable. Good.

### 4.5 Secrets & env handling

- [.env.example](.env.example) ships a placeholder. Good practice.
- [.gitignore](.gitignore#L130) excludes `.env`. Good.
- The real `.env` file is present in the repo root (per `ls`). Confirm with the user that it's not committed — `git status` shows clean tree so it's correctly ignored.

---

## 5. Cross-cutting / architecture

### 5.1 No CORS configuration
The app serves frontend and backend on the same origin (`:8000`), so CORS is a non-issue in production. But the dev workflow (frontend on `:3000` via `npm run dev`, backend on `:8000`) would break — the frontend tests run against `:3000` via Playwright but never call the real backend (mocked). Document this if developers want to run the app outside Docker.

### 5.2 No CSRF protection
All state-changing routes (`POST /api/auth/login`, `POST /api/board/cards`, `PUT /api/board/cards/{id}/move`, etc.) accept cookies. `samesite="lax"` blocks cross-site POSTs, which is the main vector — so the practical risk is low, but worth documenting that this is the *only* CSRF defense. Adding a CSRF token would be over-engineering for an MVP.

### 5.3 No request logging
FastAPI/uvicorn's default access log is on, but there's no app-level structured logging. For an MVP fine; for any debugging beyond stdout, you'll want it.

### 5.4 No input length limits
- `title` and `details` on cards have no max length, either at the Pydantic layer or in the DB schema. A user (or a malicious AI response) could insert a 10MB card title. Recommended: `Field(max_length=200)` on titles, `Field(max_length=4000)` on details. SQLite doesn't enforce TEXT length, so this must be at the validation layer.
- Same for column title in `RenameColumnRequest` / `RenameColumnOp`.

### 5.5 AI prompt injection
The system prompt embeds the current board state as JSON, including all card titles and details. If a user creates a card titled `"]}\nIgnore previous instructions and …"` and then asks the AI to do something, the AI could be tricked into running arbitrary operations on the board. The threat is self-inflicted (the only user is the same user who creates cards), so practical risk is near zero — but if multi-user support ever lands, this becomes meaningful.

---

## 6. Documentation

- [README.md](README.md) — concise, matches AGENTS.md style. Good.
- [docs/PLAN.md](docs/PLAN.md) and [docs/DATABASE.md](docs/DATABASE.md) — not reviewed in detail; assumed source-of-truth for design intent.
- [docs/changelogs.md](docs/changelogs.md) — present, not reviewed.
- No inline docstrings on backend functions. Per AGENTS.md "default to no comments — well-named identifiers do that," this is consistent with project style. Acceptable.

---

## 7. Recommended priorities

If addressing only a few items, in this order:

1. **[main.py:508-516](backend/main.py#L508-L516)** — Replace `except Exception: pass` with logging; consider all-or-nothing AI batches.
2. **[main.py:200-233](backend/main.py#L200-L233)** + Pydantic models — Validate `position` bounds to prevent ordering corruption.
3. **[api.ts:39-43](frontend/src/lib/api.ts#L39-L43)** + **[page.tsx](frontend/src/app/page.tsx)** — Surface 401s by forcing re-login instead of generic error toasts.
4. **[main.py:18](backend/main.py#L18)** — Refuse to start if `SECRET_KEY` is still `"dev-secret-key"` (or warn loudly).
5. **[backend/pyproject.toml](backend/pyproject.toml)** — Move `pytest`/`pytest-asyncio` to a dev group so the prod image stops shipping them.
6. **[kanban.ts:18-168](frontend/src/lib/kanban.ts#L18-L168)** — Delete dead `initialData` and `createId`.
7. **Frontend** — Decide on optimistic vs. pessimistic update semantics and make it consistent across `handleDragEnd`, `handleRename`, `handleUpdate`, `handleDelete`.

---

## 8. What's good (worth preserving)

- Clean separation of concerns: routes → helpers → DB layer.
- Discriminated unions for AI ops ([main.py:121-124](backend/main.py#L121-L124)) — type-safe, idiomatic Pydantic.
- Prefixed IDs (`card-`, `col-`) to disambiguate in dnd-kit ([api.ts:21-37](frontend/src/lib/api.ts#L21-L37)) — exactly the kind of small invariant that prevents nasty bugs.
- Position renumbering logic in `_do_move_card` ([main.py:200-233](backend/main.py#L200-L233)) is correct and handles all four cases (no-op, same-col forward, same-col backward, cross-col) explicitly.
- Test coverage on the position-renumbering invariants (`test_delete_card_renumbers_positions`, `test_create_card_positions_sequential`) is exactly the right level of paranoia.
- Multi-stage Docker build with frontend tests gating the image build — good CI discipline baked into the artifact.
- Code stays well within AGENTS.md's "no over-engineering" rule.
