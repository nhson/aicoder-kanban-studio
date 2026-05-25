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
};

const makeResponse = (body: unknown = null, ok = true) =>
  Promise.resolve({
    ok,
    status: ok ? 200 : 400,
    json: () => Promise.resolve(body),
  });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("KanbanBoard", () => {
  it("renders five columns", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => makeResponse(mockBoard)));
    render(<KanbanBoard onLogout={vi.fn()} onSessionExpired={vi.fn()} />);
    expect(await screen.findAllByTestId(/column-/i)).toHaveLength(5);
  });

  it("renames a column", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => makeResponse(mockBoard)));
    render(<KanbanBoard onLogout={vi.fn()} onSessionExpired={vi.fn()} />);
    const columns = await screen.findAllByTestId(/column-/i);
    const input = within(columns[0]).getByLabelText("Column title");
    await userEvent.clear(input);
    await userEvent.type(input, "New Name");
    expect(input).toHaveValue("New Name");
  });

  it("adds and removes a card", async () => {
    const createdCard = { id: 100, title: "New card", details: "Notes", position: 0 };
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string, opts?: RequestInit) => {
        if (url === "/api/board") return makeResponse(mockBoard);
        if (url === "/api/board/cards" && opts?.method === "POST")
          return makeResponse(createdCard);
        return makeResponse(null);
      })
    );
    render(<KanbanBoard onLogout={vi.fn()} onSessionExpired={vi.fn()} />);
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
});
