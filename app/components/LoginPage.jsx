"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState("loading");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => {
        if (res.ok) {
          router.replace("/");
          return null;
        }
        return fetch("/api/auth/status", { cache: "no-store" }).then((r) =>
          r.json(),
        );
      })
      .then((data) => {
        if (cancelled || !data) return;
        setMode(data.needsSetup ? "setup" : "login");
      })
      .catch(() => {
        if (!cancelled) setMode("login");
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  async function onSubmit(event) {
    event.preventDefault();
    if (busy || mode === "loading") return;
    setBusy(true);
    setError("");
    try {
      const endpoint = mode === "setup" ? "/api/auth/setup" : "/api/auth/login";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Authentication failed");
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <>
      <h1>
        {mode === "setup" ? (
          <>
            Create <span className="accent">admin</span>
          </>
        ) : (
          <>
            Sign <span className="accent">in</span>
          </>
        )}
      </h1>
      {mode === "loading" ? (
        <div className="loading" role="status" aria-live="polite">
          <span className="spinner spinner-lg" aria-hidden="true" />
          <span>Loading…</span>
        </div>
      ) : (
        <div className="auth-card">
          {mode === "setup" ? (
            <p className="muted">
              No accounts exist yet. Create the admin account to get started.
            </p>
          ) : null}
          <form className="auth-form" onSubmit={onSubmit}>
            <label htmlFor="username">Username</label>
            <input
              id="username"
              name="username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
              disabled={busy}
              autoFocus
            />
            <label htmlFor="password">Password</label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete={mode === "setup" ? "new-password" : "current-password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={mode === "setup" ? 6 : undefined}
              disabled={busy}
            />
            <button className="btn" type="submit" disabled={busy}>
              {busy ? <span className="spinner" aria-hidden="true" /> : null}
              {busy
                ? "Please wait"
                : mode === "setup"
                  ? "Create admin account"
                  : "Sign in"}
            </button>
          </form>
          {error ? <p className="error-card">{error}</p> : null}
        </div>
      )}
    </>
  );
}
