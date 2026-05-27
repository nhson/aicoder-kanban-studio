import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { KanbanBoard } from "@/components/KanbanBoard";

const mockBoard = {
  columns: [
    { id: 1, title: "Backlog", position: 0, cards: [] },
    { id: 2, title: "Discovery", position: 1, cards: [] },
    { id: 3, title: "In Progress", position: 2, cards: [] },
    { id: 4, title: "Review", position: 3, cards: [] },
    { id: 5, title: "Done", position: 4, cards: [] },
  ],
  labels: [],
};

const mockBoards = [{ id: 1, name: "My Board", card_count: 0 }];

const makeResponse = (body: unknown = null, ok = true) =>
  Promise.resolve({
    ok,
    status: ok ? 200 : 400,
    json: () => Promise.resolve(body),
  });

function makeFetch(overrides: Record<string, unknown> = {}) {
  return vi.fn().mockImplementation((url: string, opts?: RequestInit) => {
    if (url === "/api/boards") return makeResponse(mockBoards);
    if (url === "/api/auth/me") return makeResponse({ username: "testuser", display_name: null });
    if (url === "/api/board" || url.startsWith("/api/board?board_id="))
      return makeResponse(mockBoard);
    if (url === "/api/board/cards" && opts?.method === "POST")
      return makeResponse(overrides.createdCard ?? null);
    if (url === "/api/sprints" || url.startsWith("/api/sprints?board_id="))
      return makeResponse(overrides.sprints ?? []);
    if (url.startsWith("/api/activity"))
      return makeResponse([]);
    return makeResponse(overrides.default ?? null);
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("KanbanBoard", () => {
  it("renders five columns", async () => {
    vi.stubGlobal("fetch", makeFetch());
    render(
      <KanbanBoard onLogout={vi.fn()} onSessionExpired={vi.fn()} username="testuser" />
    );
    expect(await screen.findAllByTestId(/column-/i)).toHaveLength(5);
  });

  it("shows board name in header", async () => {
    vi.stubGlobal("fetch", makeFetch());
    render(
      <KanbanBoard onLogout={vi.fn()} onSessionExpired={vi.fn()} username="testuser" />
    );
    // Board name appears in both sidebar and header — just assert at least one exists
    await screen.findAllByTestId(/column-/i);
    expect(screen.getAllByText("My Board").length).toBeGreaterThanOrEqual(1);
  });

  it("shows username avatar initial in sidebar", async () => {
    vi.stubGlobal("fetch", makeFetch());
    render(
      <KanbanBoard onLogout={vi.fn()} onSessionExpired={vi.fn()} username="testuser" />
    );
    await screen.findAllByTestId(/column-/i);
    expect(screen.getByText("T")).toBeInTheDocument();
  });

  it("renames a column", async () => {
    vi.stubGlobal("fetch", makeFetch());
    render(
      <KanbanBoard onLogout={vi.fn()} onSessionExpired={vi.fn()} username="testuser" />
    );
    const columns = await screen.findAllByTestId(/column-/i);
    const input = within(columns[0]).getByLabelText("Column title");
    await userEvent.clear(input);
    await userEvent.type(input, "New Name");
    expect(input).toHaveValue("New Name");
  });

  it("adds and removes a card", async () => {
    const createdCard = { id: 100, title: "New card", details: "Notes", position: 0, priority: "none", due_date: null, story_points: null, assignee: null, sprint_id: null, labels: [], checklist: [] };
    vi.stubGlobal("fetch", makeFetch({ createdCard }));

    render(
      <KanbanBoard onLogout={vi.fn()} onSessionExpired={vi.fn()} username="testuser" />
    );
    const columns = await screen.findAllByTestId(/column-/i);
    const column = columns[0];

    await userEvent.click(within(column).getByRole("button", { name: /add a card/i }));
    await userEvent.type(within(column).getByPlaceholderText(/card title/i), "New card");
    await userEvent.type(within(column).getByPlaceholderText(/details/i), "Notes");
    await userEvent.click(within(column).getByRole("button", { name: /add card/i }));

    expect(await within(column).findByText("New card")).toBeInTheDocument();

    await userEvent.click(
      within(column).getByRole("button", { name: /delete new card/i })
    );

    await waitFor(() => {
      expect(within(column).queryByText("New card")).not.toBeInTheDocument();
    });
  });

  it("shows sidebar with board list", async () => {
    vi.stubGlobal("fetch", makeFetch());
    render(
      <KanbanBoard onLogout={vi.fn()} onSessionExpired={vi.fn()} username="testuser" />
    );
    await screen.findAllByTestId(/column-/i);
    expect(screen.getAllByText("My Board").length).toBeGreaterThan(0);
  });

  it("calls logout when sign out is clicked", async () => {
    const onLogout = vi.fn();
    vi.stubGlobal("fetch", makeFetch());
    render(
      <KanbanBoard onLogout={onLogout} onSessionExpired={vi.fn()} username="testuser" />
    );
    await screen.findAllByTestId(/column-/i);
    await userEvent.click(screen.getByText("Sign out"));
    expect(onLogout).toHaveBeenCalled();
  });

  it("renders export button in board header", async () => {
    vi.stubGlobal("fetch", makeFetch());
    render(
      <KanbanBoard onLogout={vi.fn()} onSessionExpired={vi.fn()} username="testuser" />
    );
    await screen.findAllByTestId(/column-/i);
    expect(screen.getByRole("button", { name: /export board/i })).toBeInTheDocument();
  });

  it("renders filter bar with search input", async () => {
    vi.stubGlobal("fetch", makeFetch());
    render(
      <KanbanBoard onLogout={vi.fn()} onSessionExpired={vi.fn()} username="testuser" />
    );
    await screen.findAllByTestId(/column-/i);
    expect(screen.getByLabelText(/search cards/i)).toBeInTheDocument();
  });
});
