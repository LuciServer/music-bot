"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Loader2Icon } from "lucide-react";
import Input from "./Input";
import { useToast } from "./Toast";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";

interface NavUser {
  username: string;
  role: "admin" | "user";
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
  const toast = useToast();
  const [user, setUser] = useState<NavUser | null>(null);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [changing, setChanging] = useState(false);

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

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (changing) return;
    setChanging(true);
    try {
      const res = await fetch("/api/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not change password");
      toast("Password changed", "success");
      setPasswordOpen(false);
      setCurrentPassword("");
      setNewPassword("");
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setChanging(false);
    }
  }

  if (pathname === "/login") return null;

  const homeActive = pathname === "/";
  const playlistsActive = pathname.startsWith("/playlists");
  const downloadsActive = pathname.startsWith("/downloads");
  const adminActive = pathname.startsWith("/admin");

  return (
    <>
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
            <Link
              href="/downloads"
              className={navClass(downloadsActive)}
              aria-current={downloadsActive ? "page" : undefined}
            >
              Downloads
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
              <button
                type="button"
                onClick={() => setPasswordOpen(true)}
                className="cursor-pointer underline-offset-2 hover:text-paper hover:underline"
                title="Change password"
              >
                {user.username}
              </button>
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

      <Dialog
        open={passwordOpen}
        onOpenChange={(open) => {
          if (!changing) setPasswordOpen(open);
        }}
      >
        <DialogContent className="gap-4 rounded-2xl border-paper/15 bg-ink p-5 text-paper shadow-[0_30px_70px_rgba(5,8,60,0.6)]">
          <DialogHeader>
            <DialogTitle className="font-display text-lg font-bold">
              Change password
            </DialogTitle>
            <DialogDescription className="text-paper/80">
              Set a new password for your account.
            </DialogDescription>
          </DialogHeader>
          <form className="grid gap-2.5" onSubmit={changePassword}>
            <Input
              type="password"
              placeholder="Current password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              required
              disabled={changing}
            />
            <Input
              type="password"
              placeholder="New password (6+ chars)"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              required
              minLength={6}
              disabled={changing}
            />
            <DialogFooter>
              <Button
                variant="outline"
                type="button"
                onClick={() => setPasswordOpen(false)}
                disabled={changing}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={changing}>
                {changing ? (
                  <Loader2Icon className="size-4 animate-spin" />
                ) : null}
                {changing ? "Saving" : "Change password"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
