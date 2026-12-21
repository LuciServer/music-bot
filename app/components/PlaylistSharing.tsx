"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2Icon, UserMinusIcon, UserPlusIcon } from "lucide-react";
import { useToast } from "./Toast";
import { Button } from "./ui/button";

interface UserRow {
  id: string;
  username: string;
  role: "admin" | "user";
  disabled: boolean;
}

export default function PlaylistSharing({ playlistId }: { playlistId: string }) {
  const toast = useToast();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [sharedWith, setSharedWith] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [usersRes, accessRes] = await Promise.all([
        fetch("/api/admin/users", { cache: "no-store" }),
        fetch(`/api/playlists/${encodeURIComponent(playlistId)}/access`, {
          cache: "no-store",
        }),
      ]);
      const usersData = (await usersRes.json()) as {
        users?: UserRow[];
        error?: string;
      };
      const accessData = (await accessRes.json()) as {
        sharedWith?: string[];
        error?: string;
      };
      if (!usersRes.ok) throw new Error(usersData.error || "Could not load users");
      if (!accessRes.ok) throw new Error(accessData.error || "Could not load access");
      setUsers((usersData.users || []).filter((u) => u.role !== "admin"));
      setSharedWith(accessData.sharedWith || []);
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setLoading(false);
    }
  }, [playlistId, toast]);

  useEffect(() => {
    load();
  }, [load]);

  async function setAccess(userId: string, allowed: boolean) {
    if (busyId) return;
    setBusyId(userId);
    try {
      const res = await fetch(
        `/api/playlists/${encodeURIComponent(playlistId)}/access`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId, allowed }),
        },
      );
      const data = (await res.json()) as {
        sharedWith?: string[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Could not update access");
      setSharedWith(data.sharedWith || []);
      toast(allowed ? "Playlist shared" : "Access revoked", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <h2 className="mb-2.5 mt-7 font-display text-lg font-bold text-lemon">
        Share playlist
      </h2>
      {loading ? (
        <div className="flex items-center gap-2 text-sm text-paper/65">
          <Loader2Icon className="size-4 animate-spin" /> Loading users…
        </div>
      ) : users.length === 0 ? (
        <p className="text-paper/65">No user accounts to share with yet.</p>
      ) : (
        <ul className="grid list-none gap-2.5 p-0">
          {users.map((u) => {
            const has = sharedWith.includes(u.id);
            return (
              <li
                key={u.id}
                className="flex items-center gap-3.5 rounded-2xl bg-ink px-3.5 py-2.5 shadow-[0_20px_50px_rgba(5,8,60,0.35)]"
              >
                <div className="grid min-w-0 flex-1">
                  <strong className="truncate font-semibold">{u.username}</strong>
                  <small className="text-[0.88rem] text-paper/65">
                    {has ? "Has access" : "No access"}
                  </small>
                </div>
                <Button
                  variant={has ? "outline" : "default"}
                  size="sm"
                  type="button"
                  disabled={busyId === u.id}
                  onClick={() => setAccess(u.id, !has)}
                >
                  {busyId === u.id ? (
                    <Loader2Icon className="size-4 animate-spin" />
                  ) : has ? (
                    <UserMinusIcon className="size-4" />
                  ) : (
                    <UserPlusIcon className="size-4" />
                  )}
                  {has ? "Revoke" : "Grant access"}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
