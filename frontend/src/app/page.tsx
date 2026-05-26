"use client";

import { useEffect, useState } from "react";
import { KanbanBoard } from "@/components/KanbanBoard";
import { LoginPage } from "@/components/LoginPage";

type AuthStatus = "loading" | "authenticated" | "unauthenticated";

export default function Home() {
  const [authStatus, setAuthStatus] = useState<AuthStatus>("loading");
  const [username, setUsername] = useState<string>("");

  useEffect(() => {
    fetch("/api/auth/me")
      .then(async (res) => {
        if (res.ok) {
          const data = await res.json();
          setUsername(data.username);
          setAuthStatus("authenticated");
        } else {
          setAuthStatus("unauthenticated");
        }
      })
      .catch(() => setAuthStatus("unauthenticated"));
  }, []);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setAuthStatus("unauthenticated");
    setUsername("");
  };

  const handleSessionExpired = () => {
    setAuthStatus("unauthenticated");
    setUsername("");
  };

  const handleLoginSuccess = async () => {
    const res = await fetch("/api/auth/me");
    if (res.ok) {
      const data = await res.json();
      setUsername(data.username);
    }
    setAuthStatus("authenticated");
  };

  if (authStatus === "loading") return null;
  if (authStatus === "unauthenticated") {
    return <LoginPage onLoginSuccess={handleLoginSuccess} />;
  }
  return (
    <KanbanBoard
      onLogout={handleLogout}
      onSessionExpired={handleSessionExpired}
      username={username}
    />
  );
}
