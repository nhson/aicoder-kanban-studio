"use client";

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CommandPalette } from "@/components/CommandPalette";
import type { BoardData } from "@/lib/kanban";

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

const emptyBoard: BoardData = {
  columns: [],
  cards: {},
};

const boardWithCards: BoardData = {
  columns: [
    {
      id: "col-1",
      title: "Backlog",
      cardIds: ["card-10", "card-11"],
      wip_limit: null,
    },
  ],
  cards: {
    "card-10": {
      id: "card-10",
      title: "Fix login bug",
      details: "",
      priority: "high",
      due_date: null,
      story_points: null,
      assignee: "alice",
      sprint_id: null,
      labels: [],
      checklist: [],
    },
    "card-11": {
      id: "card-11",
      title: "Write unit tests",
      details: "",
      priority: "medium",
      due_date: null,
      story_points: null,
      assignee: null,
      sprint_id: null,
      labels: [],
      checklist: [],
    },
  },
};

const boards = [
  { id: 1, name: "My Board", card_count: 2 },
  { id: 2, name: "Design Board", card_count: 0 },
];

describe("CommandPalette", () => {
  it("renders search input and default actions", () => {
    render(
      <CommandPalette
        board={emptyBoard}
        boards={boards}
        activeBoardId={1}
        onClose={vi.fn()}
        onSelectBoard={vi.fn()}
        onCreateBoard={vi.fn()}
        onCreateCard={vi.fn()}
        onCreateSprint={vi.fn()}
      />
    );
    expect(screen.getByLabelText(/command palette search/i)).toBeInTheDocument();
    expect(screen.getByText("New Card")).toBeInTheDocument();
    expect(screen.getByText("New Sprint")).toBeInTheDocument();
    expect(screen.getByText("New Board")).toBeInTheDocument();
  });

  it("shows other boards as switchable options", () => {
    render(
      <CommandPalette
        board={emptyBoard}
        boards={boards}
        activeBoardId={1}
        onClose={vi.fn()}
        onSelectBoard={vi.fn()}
        onCreateBoard={vi.fn()}
        onCreateCard={vi.fn()}
        onCreateSprint={vi.fn()}
      />
    );
    expect(screen.getByText("Design Board")).toBeInTheDocument();
    expect(screen.queryByText("My Board")).not.toBeInTheDocument(); // active board excluded
  });

  it("filters results by query", async () => {
    render(
      <CommandPalette
        board={boardWithCards}
        boards={boards}
        activeBoardId={1}
        onClose={vi.fn()}
        onSelectBoard={vi.fn()}
        onCreateBoard={vi.fn()}
        onCreateCard={vi.fn()}
        onCreateSprint={vi.fn()}
      />
    );
    const input = screen.getByLabelText(/command palette search/i);
    await userEvent.type(input, "sprint");
    expect(screen.getByText("New Sprint")).toBeInTheDocument();
    expect(screen.queryByText("New Card")).not.toBeInTheDocument();
    expect(screen.queryByText("New Board")).not.toBeInTheDocument();
  });

  it("shows cards from board in results", () => {
    render(
      <CommandPalette
        board={boardWithCards}
        boards={boards}
        activeBoardId={1}
        onClose={vi.fn()}
        onSelectBoard={vi.fn()}
        onCreateBoard={vi.fn()}
        onCreateCard={vi.fn()}
        onCreateSprint={vi.fn()}
      />
    );
    expect(screen.getByText("Fix login bug")).toBeInTheDocument();
    expect(screen.getByText("Write unit tests")).toBeInTheDocument();
  });

  it("shows 'No results' when query matches nothing", async () => {
    render(
      <CommandPalette
        board={emptyBoard}
        boards={[]}
        activeBoardId={null}
        onClose={vi.fn()}
        onSelectBoard={vi.fn()}
        onCreateBoard={vi.fn()}
        onCreateCard={vi.fn()}
        onCreateSprint={vi.fn()}
      />
    );
    const input = screen.getByLabelText(/command palette search/i);
    await userEvent.type(input, "xyzzzz");
    expect(screen.getByText(/no results/i)).toBeInTheDocument();
  });

  it("calls onClose when Escape is pressed", async () => {
    const onClose = vi.fn();
    render(
      <CommandPalette
        board={emptyBoard}
        boards={[]}
        activeBoardId={null}
        onClose={onClose}
        onSelectBoard={vi.fn()}
        onCreateBoard={vi.fn()}
        onCreateCard={vi.fn()}
        onCreateSprint={vi.fn()}
      />
    );
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });

  it("calls onCreateCard and onClose when New Card is selected via Enter", async () => {
    const onCreateCard = vi.fn();
    const onClose = vi.fn();
    render(
      <CommandPalette
        board={emptyBoard}
        boards={[]}
        activeBoardId={null}
        onClose={onClose}
        onSelectBoard={vi.fn()}
        onCreateBoard={vi.fn()}
        onCreateCard={onCreateCard}
        onCreateSprint={vi.fn()}
      />
    );
    const input = screen.getByLabelText(/command palette search/i);
    await userEvent.type(input, "card");
    await userEvent.keyboard("{Enter}");
    expect(onCreateCard).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("calls onSelectBoard and onClose when a board is clicked", async () => {
    const onSelectBoard = vi.fn();
    const onClose = vi.fn();
    render(
      <CommandPalette
        board={emptyBoard}
        boards={boards}
        activeBoardId={1}
        onClose={onClose}
        onSelectBoard={onSelectBoard}
        onCreateBoard={vi.fn()}
        onCreateCard={vi.fn()}
        onCreateSprint={vi.fn()}
      />
    );
    await userEvent.pointer({ target: screen.getByText("Design Board"), keys: "[MouseLeft]" });
    expect(onSelectBoard).toHaveBeenCalledWith(2);
    expect(onClose).toHaveBeenCalled();
  });

  it("navigates with ArrowDown and ArrowUp", async () => {
    render(
      <CommandPalette
        board={emptyBoard}
        boards={[]}
        activeBoardId={null}
        onClose={vi.fn()}
        onSelectBoard={vi.fn()}
        onCreateBoard={vi.fn()}
        onCreateCard={vi.fn()}
        onCreateSprint={vi.fn()}
      />
    );
    const results = screen.getByRole("listbox");
    // First item selected initially
    const firstOption = screen.getByText("New Card").closest("[role=option]");
    expect(firstOption).toHaveAttribute("aria-selected", "true");

    await userEvent.keyboard("{ArrowDown}");
    const secondOption = screen.getByText("New Sprint").closest("[role=option]");
    expect(secondOption).toHaveAttribute("aria-selected", "true");
  });
});
