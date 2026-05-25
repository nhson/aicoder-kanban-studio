import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AIChatWidget } from "@/components/AIChatWidget";

const makeResponse = (body: unknown, ok = true) =>
  Promise.resolve({ ok, status: ok ? 200 : 400, json: () => Promise.resolve(body) });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("AIChatWidget", () => {
  it("renders the FAB button", () => {
    render(<AIChatWidget onBoardUpdate={vi.fn()} />);
    expect(screen.getByLabelText("Open AI chat")).toBeInTheDocument();
  });

  it("FAB click opens the chat panel", async () => {
    render(<AIChatWidget onBoardUpdate={vi.fn()} />);
    await userEvent.click(screen.getByLabelText("Open AI chat"));
    expect(screen.getByLabelText("Close AI chat")).toBeInTheDocument();
    expect(screen.getByLabelText("Chat input")).toBeInTheDocument();
  });

  it("FAB click again closes the chat panel", async () => {
    render(<AIChatWidget onBoardUpdate={vi.fn()} />);
    const fab = screen.getByLabelText("Open AI chat");
    await userEvent.click(fab);
    await userEvent.click(screen.getByLabelText("Close AI chat"));
    expect(screen.getByLabelText("Open AI chat")).toBeInTheDocument();
  });

  it("close button inside panel closes the chat panel", async () => {
    render(<AIChatWidget onBoardUpdate={vi.fn()} />);
    await userEvent.click(screen.getByLabelText("Open AI chat"));
    await userEvent.click(screen.getByLabelText("Close chat"));
    expect(screen.getByLabelText("Open AI chat")).toBeInTheDocument();
  });

  it("shows user message in thread after submit", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(makeResponse({ reply: "Hello back!", board_updated: false }))
    );
    render(<AIChatWidget onBoardUpdate={vi.fn()} />);
    await userEvent.click(screen.getByLabelText("Open AI chat"));
    await userEvent.type(screen.getByLabelText("Chat input"), "Hi there");
    await userEvent.click(screen.getByLabelText("Send message"));
    expect(screen.getByText("Hi there")).toBeInTheDocument();
  });

  it("shows AI reply after loading", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(makeResponse({ reply: "I can help you!", board_updated: false }))
    );
    render(<AIChatWidget onBoardUpdate={vi.fn()} />);
    await userEvent.click(screen.getByLabelText("Open AI chat"));
    await userEvent.type(screen.getByLabelText("Chat input"), "Hello");
    await userEvent.click(screen.getByLabelText("Send message"));
    expect(await screen.findByText("I can help you!")).toBeInTheDocument();
  });

  it("calls onBoardUpdate when board_updated is true", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(makeResponse({ reply: "Done!", board_updated: true }))
    );
    const onBoardUpdate = vi.fn();
    render(<AIChatWidget onBoardUpdate={onBoardUpdate} />);
    await userEvent.click(screen.getByLabelText("Open AI chat"));
    await userEvent.type(screen.getByLabelText("Chat input"), "Create a card");
    await userEvent.click(screen.getByLabelText("Send message"));
    await waitFor(() => expect(onBoardUpdate).toHaveBeenCalledOnce());
  });

  it("clears input after send", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(makeResponse({ reply: "OK", board_updated: false }))
    );
    render(<AIChatWidget onBoardUpdate={vi.fn()} />);
    await userEvent.click(screen.getByLabelText("Open AI chat"));
    const input = screen.getByLabelText("Chat input");
    await userEvent.type(input, "Hello");
    await userEvent.click(screen.getByLabelText("Send message"));
    expect(input).toHaveValue("");
  });
});
