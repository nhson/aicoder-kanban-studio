"use client";

import { render, screen, waitFor } from "@testing-library/react";
import { ActivityLog } from "@/components/ActivityLog";
import type { ActivityEvent } from "@/lib/api";

const makeResponse = (body: unknown, ok = true) =>
  Promise.resolve({
    ok,
    status: ok ? 200 : 400,
    json: () => Promise.resolve(body),
  });

afterEach(() => {
  vi.unstubAllGlobals();
});

const sampleEvents: ActivityEvent[] = [
  {
    id: 1,
    actor: "alice",
    action: "card_created",
    details: { title: "Fix bug", column: "Backlog" },
    card_id: 10,
    sprint_id: null,
    created_at: new Date(Date.now() - 30000).toISOString().replace("Z", ""),
  },
  {
    id: 2,
    actor: "bob",
    action: "card_moved",
    details: { title: "Fix bug", from: "Backlog", to: "In Progress" },
    card_id: 10,
    sprint_id: null,
    created_at: new Date(Date.now() - 120000).toISOString().replace("Z", ""),
  },
  {
    id: 3,
    actor: "alice",
    action: "sprint_status",
    details: { sprint: "Sprint 1", status: "active" },
    card_id: null,
    sprint_id: 5,
    created_at: new Date(Date.now() - 3600000).toISOString().replace("Z", ""),
  },
];

describe("ActivityLog", () => {
  it("shows loading state initially", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockReturnValue(new Promise(() => {})) // never resolves
    );
    render(<ActivityLog boardId={1} />);
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
  });

  it("shows 'No activity yet' when empty", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(() => makeResponse([]))
    );
    render(<ActivityLog boardId={1} />);
    expect(await screen.findByText(/no activity yet/i)).toBeInTheDocument();
  });

  it("renders card_created event", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(() => makeResponse(sampleEvents))
    );
    render(<ActivityLog boardId={1} />);
    expect(await screen.findByText(/Created "Fix bug" in Backlog/)).toBeInTheDocument();
    expect(screen.getAllByText(/alice/).length).toBeGreaterThan(0);
  });

  it("renders card_moved event", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(() => makeResponse(sampleEvents))
    );
    render(<ActivityLog boardId={1} />);
    expect(
      await screen.findByText(/Moved "Fix bug" from Backlog to In Progress/)
    ).toBeInTheDocument();
    expect(screen.getByText(/bob/)).toBeInTheDocument();
  });

  it("renders sprint_status event", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(() => makeResponse(sampleEvents))
    );
    render(<ActivityLog boardId={1} />);
    expect(
      await screen.findByText(/Sprint "Sprint 1" → active/)
    ).toBeInTheDocument();
  });

  it("refreshes when refreshKey changes", async () => {
    const mockFetch = vi.fn().mockImplementation(() => makeResponse([]));
    vi.stubGlobal("fetch", mockFetch);
    const { rerender } = render(<ActivityLog boardId={1} refreshKey={0} />);
    await screen.findByText(/no activity yet/i);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    rerender(<ActivityLog boardId={1} refreshKey={1} />);
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2));
  });
});
