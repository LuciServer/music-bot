"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export default function Nav() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState(null);

  useEffect(() => {
    if (pathname === "/login") {
      setUser(null);
      return;
    }
    let cancelled = false;
    fetch("/api/auth/me", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("not signed in");
        return res.json();
      })
      .then((data) => {
        if (!cancelled) setUser(data.user);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      });
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    router.push("/login");
    router.refresh();
  }

  if (pathname === "/login") return null;

  const homeActive = pathname === "/";
  const playlistsActive = pathname.startsWith("/playlists");
  const adminActive = pathname.startsWith("/admin");

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <nav className="nav" aria-label="Main">
          <Link
            href="/"
            className={homeActive ? "active" : ""}
            aria-current={homeActive ? "page" : undefined}
          >
            Home
          </Link>
          <Link
            href="/playlists"
            className={playlistsActive ? "active" : ""}
            aria-current={playlistsActive ? "page" : undefined}
          >
            Playlists
          </Link>
          {user?.role === "admin" ? (
            <Link
              href="/admin/users"
              className={adminActive ? "active" : ""}
              aria-current={adminActive ? "page" : undefined}
            >
              Users
            </Link>
          ) : null}
        </nav>
        {user ? (
          <div className="nav-user">
            <span>{user.username}</span>
            <button className="btn btn-small" type="button" onClick={logout}>
              Log out
            </button>
          </div>
        ) : null}
      </div>
    </header>
  );
}
