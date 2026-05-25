"use client";

import { useEffect, useState } from "react";
import { KanbanBoard } from "@/components/KanbanBoard";
import { LoginPage } from "@/components/LoginPage";

type AuthStatus = "loading" | "authenticated" | "unauthenticated";

export default function Home() {
  const [authStatus, setAuthStatus] = useState<AuthStatus>("loading");

  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => setAuthStatus(res.ok ? "authenticated" : "unauthenticated"))
      .catch(() => setAuthStatus("unauthenticated"));
  }, []);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setAuthStatus("unauthenticated");
  };

  const handleSessionExpired = () => setAuthStatus("unauthenticated");

  if (authStatus === "loading") return null;
  if (authStatus === "unauthenticated") {
    return <LoginPage onLoginSuccess={() => setAuthStatus("authenticated")} />;
  }
  return <KanbanBoard onLogout={handleLogout} onSessionExpired={handleSessionExpired} />;
}
