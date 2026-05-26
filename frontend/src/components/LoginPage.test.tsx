import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LoginPage } from "@/components/LoginPage";

describe("LoginPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // --- Login mode (default) ---

  it("renders username, password fields and sign in button", () => {
    render(<LoginPage onLoginSuccess={vi.fn()} />);
    expect(screen.getByLabelText(/^username/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^sign in$/i })).toBeInTheDocument();
  });

  it("shows mode toggle buttons for Login and Register", () => {
    render(<LoginPage onLoginSuccess={vi.fn()} />);
    expect(screen.getByRole("button", { name: /^login$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^register$/i })).toBeInTheDocument();
  });

  it("shows error message on failed login", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    render(<LoginPage onLoginSuccess={vi.fn()} />);
    await userEvent.type(screen.getByLabelText(/^username/i), "user");
    await userEvent.type(screen.getByLabelText(/^password$/i), "wrong");
    await userEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
    expect(await screen.findByText(/invalid username or password/i)).toBeInTheDocument();
  });

  it("calls onLoginSuccess on successful login", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true }));
    const onLoginSuccess = vi.fn();
    render(<LoginPage onLoginSuccess={onLoginSuccess} />);
    await userEvent.type(screen.getByLabelText(/^username/i), "user");
    await userEvent.type(screen.getByLabelText(/^password$/i), "password");
    await userEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
    expect(onLoginSuccess).toHaveBeenCalledOnce();
  });

  it("shows connection error when fetch throws", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Network error")));
    render(<LoginPage onLoginSuccess={vi.fn()} />);
    await userEvent.type(screen.getByLabelText(/^username/i), "user");
    await userEvent.type(screen.getByLabelText(/^password$/i), "password");
    await userEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
    expect(await screen.findByText(/could not connect/i)).toBeInTheDocument();
  });

  // --- Register mode ---

  it("switches to register mode and shows confirm password field", async () => {
    render(<LoginPage onLoginSuccess={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: /^register$/i }));
    expect(screen.getByLabelText(/confirm password/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /create account/i })).toBeInTheDocument();
  });

  it("shows error when passwords do not match", async () => {
    render(<LoginPage onLoginSuccess={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: /^register$/i }));
    await userEvent.type(screen.getByLabelText(/^username/i), "newuser");
    await userEvent.type(screen.getByLabelText(/^password$/i), "abc123");
    await userEvent.type(screen.getByLabelText(/confirm password/i), "different");
    await userEvent.click(screen.getByRole("button", { name: /create account/i }));
    expect(await screen.findByText(/passwords do not match/i)).toBeInTheDocument();
  });

  it("shows error when password too short in register", async () => {
    render(<LoginPage onLoginSuccess={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: /^register$/i }));
    await userEvent.type(screen.getByLabelText(/^username/i), "newuser");
    await userEvent.type(screen.getByLabelText(/^password$/i), "abc");
    await userEvent.type(screen.getByLabelText(/confirm password/i), "abc");
    await userEvent.click(screen.getByRole("button", { name: /create account/i }));
    expect(await screen.findByText(/at least 6 characters/i)).toBeInTheDocument();
  });

  it("calls onLoginSuccess after successful registration", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, status: 201, json: () => Promise.resolve({ ok: true }) })
    );
    const onLoginSuccess = vi.fn();
    render(<LoginPage onLoginSuccess={onLoginSuccess} />);
    await userEvent.click(screen.getByRole("button", { name: /^register$/i }));
    await userEvent.type(screen.getByLabelText(/^username/i), "newuser");
    await userEvent.type(screen.getByLabelText(/^password$/i), "secure123");
    await userEvent.type(screen.getByLabelText(/confirm password/i), "secure123");
    await userEvent.click(screen.getByRole("button", { name: /create account/i }));
    expect(onLoginSuccess).toHaveBeenCalledOnce();
  });

  it("clears form when switching modes", async () => {
    render(<LoginPage onLoginSuccess={vi.fn()} />);
    await userEvent.type(screen.getByLabelText(/^username/i), "testuser");
    await userEvent.click(screen.getByRole("button", { name: /^register$/i }));
    expect(screen.getByLabelText(/^username/i)).toHaveValue("");
  });
});
