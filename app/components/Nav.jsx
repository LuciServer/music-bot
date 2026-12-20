"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function Nav() {
  const pathname = usePathname();
  const homeActive = pathname === "/";
  const playlistsActive = pathname.startsWith("/playlists");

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
        </nav>
      </div>
    </header>
  );
}
