"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "./ui/button";

interface NavUser {
  username: string;
  role: "admin" | "member";
}

function navClass(active: boolean): string {
  return [
    "relative px-0.5 py-1.5 text-[0.95rem] font-semibold transition-colors",
    "after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:origin-left after:rounded after:bg-lemon after:transition-transform",
    active ? "text-lemon after:scale-x-100" : "text-paper/70 after:scale-x-0 hover:text-paper",
  ].join(" ");
}

export default function Nav() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<NavUser | null>(null);

  useEffect(() => {
    if (pathname === "/login") {
      setUser(null);
      return;
    }
    let cancelled = false;
    fetch("/api/auth/me", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("not signed in");
        return (await res.json()) as { user: NavUser };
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
    <header className="sticky top-0 z-20 border-b border-paper/15 bg-ink/30 backdrop-blur-xl backdrop-saturate-150">
      <div className="mx-auto flex w-full max-w-[880px] items-center justify-between gap-4 px-5 py-2.5">
        <nav className="flex gap-6" aria-label="Main">
          <Link
            href="/"
            className={navClass(homeActive)}
            aria-current={homeActive ? "page" : undefined}
          >
            Home
          </Link>
          <Link
            href="/playlists"
            className={navClass(playlistsActive)}
            aria-current={playlistsActive ? "page" : undefined}
          >
            Playlists
          </Link>
          {user?.role === "admin" ? (
            <Link
              href="/admin/users"
              className={navClass(adminActive)}
              aria-current={adminActive ? "page" : undefined}
            >
              Users
            </Link>
          ) : null}
        </nav>
        {user ? (
          <div className="flex items-center gap-2.5 text-sm text-paper/75">
            <span>{user.username}</span>
            <Button
              variant="ghost"
              size="sm"
              type="button"
              onClick={logout}
              className="text-paper/75 hover:bg-paper/10 hover:text-paper"
            >
              Log out
            </Button>
          </div>
        ) : null}
      </div>
    </header>
  );
}
