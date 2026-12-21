"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  useEffect,
  useState,
  type ComponentType,
  type FormEvent,
} from "react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  HomeIcon,
  KeyRoundIcon,
  ListMusicIcon,
  Loader2Icon,
  LogOutIcon,
  MusicIcon,
  UsersIcon,
} from "lucide-react";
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

interface NavItem {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  active: (pathname: string) => boolean;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Home", icon: HomeIcon, active: (p) => p === "/" },
  {
    href: "/playlists",
    label: "Playlists",
    icon: ListMusicIcon,
    active: (p) => p.startsWith("/playlists"),
  },
  {
    href: "/downloads",
    label: "Downloads",
    icon: DownloadIcon,
    active: (p) => p.startsWith("/downloads"),
  },
];

const COLLAPSE_KEY = "sidebar-collapsed";

export default function Nav() {
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const [user, setUser] = useState<NavUser | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [changing, setChanging] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSE_KEY) === "1");
    } catch {
      // Storage unavailable.
    }
  }, []);

  function toggleSidebar() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
      } catch {
        // Storage unavailable.
      }
      return next;
    });
  }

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

  const items: NavItem[] =
    user?.role === "admin"
      ? [
          ...NAV_ITEMS,
          {
            href: "/admin/users",
            label: "Users",
            icon: UsersIcon,
            active: (p) => p.startsWith("/admin"),
          },
        ]
      : NAV_ITEMS;

  return (
    <>
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 flex-col gap-6 border-r border-paper/10 bg-ink p-3 transition-[width] duration-200 md:flex ${
          collapsed ? "w-[72px] items-center" : "w-60"
        }`}
      >
        <div
          className={`flex w-full items-center gap-1 ${
            collapsed ? "justify-center" : "justify-between px-1"
          }`}
        >
          <Link
            href="/"
            className="flex min-w-0 items-center gap-2 font-display text-lg font-extrabold tracking-tight text-paper"
            title="MusicBot"
          >
            <MusicIcon className="size-5 shrink-0 text-lemon" />
            {!collapsed ? <span className="truncate">MusicBot</span> : null}
          </Link>
          <Button
            variant="ghost"
            size="icon-sm"
            type="button"
            onClick={toggleSidebar}
            aria-label={collapsed ? "Open sidebar" : "Close sidebar"}
            title={collapsed ? "Open sidebar" : "Close sidebar"}
            className="shrink-0 text-paper/60 hover:bg-paper/10 hover:text-paper"
          >
            {collapsed ? (
              <ChevronRightIcon className="size-4" />
            ) : (
              <ChevronLeftIcon className="size-4" />
            )}
          </Button>
        </div>
        <nav
          className={`flex w-full flex-1 flex-col gap-1 ${
            collapsed ? "items-center" : ""
          }`}
          aria-label="Main"
        >
          {items.map((item) => {
            const Icon = item.icon;
            const isActive = item.active(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-label={item.label}
                title={item.label}
                aria-current={isActive ? "page" : undefined}
                className={`flex items-center gap-3 rounded-xl text-sm font-semibold transition-colors ${
                  collapsed
                    ? "size-10 justify-center"
                    : "w-full px-3 py-2.5"
                } ${
                  isActive
                    ? "bg-lemon text-white"
                    : "text-paper/70 hover:bg-paper/10 hover:text-paper"
                }`}
              >
                <Icon className="size-4 shrink-0" />
                {!collapsed ? <span className="truncate">{item.label}</span> : null}
              </Link>
            );
          })}
        </nav>
        {user ? (
          <div
            className={`grid w-full gap-1 border-t border-paper/10 pt-3 ${
              collapsed ? "place-items-center" : ""
            }`}
          >
            {collapsed ? (
              <>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  type="button"
                  onClick={() => setPasswordOpen(true)}
                  aria-label="Change password"
                  title={user.username}
                  className="text-paper/70 hover:bg-paper/10 hover:text-paper"
                >
                  <KeyRoundIcon className="size-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  type="button"
                  onClick={logout}
                  aria-label="Log out"
                  title="Log out"
                  className="text-paper/70 hover:bg-paper/10 hover:text-paper"
                >
                  <LogOutIcon className="size-4" />
                </Button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setPasswordOpen(true)}
                  className="truncate px-1 text-left text-xs text-paper/65 underline-offset-2 hover:text-paper hover:underline"
                  title={`Change password (${user.username})`}
                >
                  {user.username}
                </button>
                <Button
                  variant="ghost"
                  size="sm"
                  type="button"
                  onClick={logout}
                  className="justify-start text-paper/70 hover:bg-paper/10 hover:text-paper"
                >
                  <LogOutIcon className="size-4" />
                  Log out
                </Button>
              </>
            )}
          </div>
        ) : null}
      </aside>

      <header className="sticky top-0 z-20 flex items-center gap-2 border-b border-paper/10 bg-ink/95 px-4 py-2 md:hidden">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-1.5 font-display text-sm font-extrabold text-paper"
        >
          <MusicIcon className="size-4 text-lemon" />
          MusicBot
        </Link>
        <nav
          className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto"
          aria-label="Main"
        >
          {items.map((item) => {
            const isActive = item.active(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                  isActive
                    ? "bg-lemon text-white"
                    : "text-paper/70 hover:bg-paper/10 hover:text-paper"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        {user ? (
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => setPasswordOpen(true)}
              className="max-w-[70px] truncate text-xs text-paper/70 hover:text-paper"
              title={user.username}
            >
              {user.username}
            </button>
            <Button
              variant="ghost"
              size="icon-sm"
              type="button"
              onClick={logout}
              aria-label="Log out"
              className="text-paper/70 hover:bg-paper/10 hover:text-paper"
            >
              <LogOutIcon className="size-4" />
            </Button>
          </div>
        ) : null}
      </header>

      <Dialog
        open={passwordOpen}
        onOpenChange={(open) => {
          if (!changing) setPasswordOpen(open);
        }}
      >
        <DialogContent className="gap-4 rounded-2xl border-paper/10 bg-ink p-5 text-paper shadow-[0_30px_70px_rgba(0,0,0,0.6)]">
          <DialogHeader>
            <DialogTitle className="font-display text-lg font-bold">
              Change password
            </DialogTitle>
            <DialogDescription className="text-paper/70">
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
