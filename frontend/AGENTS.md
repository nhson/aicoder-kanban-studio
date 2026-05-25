# Frontend Codebase

## Overview

A Kanban board SPA built with Next.js 15 and React 19. Currently frontend-only with in-memory state — no backend or auth. This is the starting point; future parts add auth, API integration, and an AI chat sidebar.

## Stack

- **Next.js 15** (React 19, TypeScript)
- **Tailwind CSS 4** for styling
- **@dnd-kit** (core, sortable, utilities) for drag-and-drop
- **Vitest** + **React Testing Library** for unit tests
- **Playwright** for E2E tests

## Directory Structure

```
src/
  app/
    layout.tsx          # Root layout: fonts (Space Grotesk, Manrope), metadata
    page.tsx            # Home page: renders <KanbanBoard />
    globals.css         # CSS custom properties (colors, shadows, surfaces)
  components/
    KanbanBoard.tsx     # Root stateful component; owns all board state
    KanbanColumn.tsx    # Column with droppable zone; editable title
    KanbanCard.tsx      # Draggable card with title, details, delete
    KanbanCardPreview.tsx  # Drag overlay shown while a card is being dragged
    NewCardForm.tsx     # Expandable form to add a card to a column
    KanbanBoard.test.tsx   # Unit tests for KanbanBoard
  lib/
    kanban.ts           # Types (Card, Column, BoardData), moveCard(), createId(), initial data
    kanban.test.ts      # Unit tests for kanban logic
  test/
    setup.ts            # Vitest setup (imports @testing-library/jest-dom)
    vitest.d.ts         # TypeScript declarations for jest-dom matchers
tests/
  kanban.spec.ts        # Playwright E2E tests
```

## Data Model

Defined in `src/lib/kanban.ts`:

```typescript
type Card = { id: string; title: string; details: string };

type Column = { id: string; title: string; cardIds: string[] };

type BoardData = {
  columns: Column[];
  cards: Record<string, Card>;  // flat map: cardId -> Card
};
```

State is normalized: columns store card IDs, not card objects. Cards live in a flat map on `BoardData`.

## State Management

All state lives in `KanbanBoard.tsx` via `useState`:
- `board: BoardData` — full board
- `activeCardId: string | null` — card currently being dragged

No external state library. One-way data flow: child components receive props and fire callbacks (`onRename`, `onAddCard`, `onDeleteCard`).

## Key Logic

| Function | Location | What it does |
|---|---|---|
| `moveCard(board, cardId, toColumnId, toIndex)` | `lib/kanban.ts` | Moves a card within or between columns; returns new BoardData |
| `createId(prefix)` | `lib/kanban.ts` | Generates a unique ID (`prefix-<random><timestamp>`) |
| `handleDragEnd` | KanbanBoard.tsx | Resolves drag event, calls `moveCard`, updates state |
| `handleRenameColumn` | KanbanBoard.tsx | Updates column title in place |
| `handleAddCard` | KanbanBoard.tsx | Creates card via `createId`, appends to column |
| `handleDeleteCard` | KanbanBoard.tsx | Removes card from board and column's cardIds |

## Drag-and-Drop

- `DndContext` wraps the board; uses `PointerSensor` with 6px activation distance
- Collision detection: `closestCorners`
- `KanbanColumn` uses `useDroppable({ id: column.id })`
- `KanbanCard` uses `useSortable({ id: card.id })`
- `DragOverlay` renders `KanbanCardPreview` while dragging
- Visual feedback: dragged card fades to 60% opacity; target column gets a yellow ring

## Styling Conventions

CSS custom properties defined in `globals.css`:
- `--accent-yellow: #ecad0a`
- `--primary-blue: #209dd7`
- `--secondary-purple: #753991`
- `--navy-dark: #032147`
- `--gray-text: #888888`

Components use Tailwind utilities throughout; no component-scoped CSS files.

## Testing

Run unit tests: `npm test`
Run E2E tests: `npm run test:e2e` (requires a running app)

Unit tests cover `moveCard` logic, component rendering, form interactions.
E2E tests cover: adding a card, dragging a card between columns, renaming a column.

## What is NOT yet implemented

- Authentication / login
- Backend API integration (all state is in-memory, lost on reload)
- AI chat sidebar
- Persistent data

These will be added in Parts 4–10 of the build plan (`docs/PLAN.md`).
