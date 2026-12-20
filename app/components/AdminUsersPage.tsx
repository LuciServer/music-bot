"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Loader2Icon } from "lucide-react";
import ConfirmDialog from "./ConfirmDialog";
import Input from "./Input";
import Select from "./Select";
import { useToast } from "./Toast";
import { Button } from "./ui/button";

interface UserRow {
  id: string;
  username: string;
  role: "admin" | "member";
  disabled: boolean;
}

const ROLE_OPTIONS = [
  { value: "member", label: "Member" },
  { value: "admin", label: "Admin" },
];

export default function AdminUsersPage() {
  const toast = useToast();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"admin" | "member">("member");
  const [busy, setBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<UserRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/users", { cache: "no-store" });
      const data = (await res.json()) as { users?: UserRow[]; error?: string };
      if (!res.ok) throw new Error(data.error || "Could not load users");
      setUsers(data.users || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, role }),
      });
      const data = (await res.json()) as {
        user?: { username: string };
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Could not create user");
      toast(`User "${data.user?.username || username}" created`, "success");
      setUsername("");
      setPassword("");
      setRole("member");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function updateUser(id: string, patch: Record<string, unknown>) {
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not update user");
      toast("User updated", "success");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    }
  }

  async function confirmDelete() {
    if (!pendingDelete || deleteBusy) return;
    setDeleteBusy(true);
    try {
      const res = await fetch(
        `/api/admin/users/${encodeURIComponent(pendingDelete.id)}`,
        { method: "DELETE" },
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not delete user");
      toast(`User "${pendingDelete.username}" deleted`, "success");
      setPendingDelete(null);
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <>
      <h1 className="mb-3 mt-4 font-display text-[clamp(2.2rem,6vw,3.6rem)] leading-[0.98] font-extrabold tracking-[-0.03em] [font-variation-settings:'wdth'_78]">
        Manage <span className="text-lemon">users</span>
      </h1>
      {error ? (
        <p className="mt-4 rounded-xl border border-red-400/40 bg-red-400/15 px-4 py-3.5 break-words">
          {error}
        </p>
      ) : null}

      <h2 className="mb-2.5 mt-7 font-display text-lg font-bold text-lemon">
        New user
      </h2>
      <form
        className="flex flex-wrap gap-2.5 [&_input]:max-w-[280px]"
        onSubmit={onCreate}
      >
        <Input
          name="username"
          type="text"
          placeholder="Username"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          required
          disabled={busy}
        />
        <Input
          name="password"
          type="password"
          placeholder="Password (6+ chars)"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
          minLength={6}
          disabled={busy}
        />
        <Select
          value={role}
          onValueChange={(value) =>
            setRole(value === "admin" ? "admin" : "member")
          }
          options={ROLE_OPTIONS}
          disabled={busy}
          aria-label="Role"
        />
        <Button type="submit" disabled={busy} className="h-11">
          {busy ? <Loader2Icon className="size-4 animate-spin" /> : null}
          {busy ? "Creating" : "Create user"}
        </Button>
      </form>

      <h2 className="mb-2.5 mt-7 font-display text-lg font-bold text-lemon">
        Users ({users.length})
      </h2>
      {loading ? (
        <div
          className="flex min-h-[30vh] flex-col items-center justify-center gap-3 py-6 text-[0.95rem] text-paper/75"
          role="status"
          aria-live="polite"
        >
          <Loader2Icon className="size-8 animate-spin text-lemon" />
          <span>Loading…</span>
        </div>
      ) : (
        <ul className="grid list-none gap-2.5 p-0">
          {users.map((u) => (
            <li
              key={u.id}
              className="flex items-center gap-3.5 rounded-2xl bg-ink px-3.5 py-2.5 shadow-[0_20px_50px_rgba(5,8,60,0.35)] transition hover:bg-[#121848]"
            >
              <div className="grid min-w-0 flex-1">
                <strong className="truncate font-semibold">{u.username}</strong>
                <small className="text-[0.88rem] text-paper/65">
                  {u.role} · {u.disabled ? "disabled" : "active"}
                </small>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={u.role}
                  onValueChange={(value) => updateUser(u.id, { role: value })}
                  options={ROLE_OPTIONS}
                  aria-label={`Role for ${u.username}`}
                  className="h-9 min-w-[130px] px-3"
                />
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={() => updateUser(u.id, { disabled: !u.disabled })}
                >
                  {u.disabled ? "Enable" : "Disable"}
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  type="button"
                  onClick={() => setPendingDelete(u)}
                >
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete user"
        message={
          pendingDelete
            ? `Delete "${pendingDelete.username}"? Their playlists stay in Apple Music but become admin-only.`
            : ""
        }
        confirmLabel="Delete user"
        busyLabel="Deleting"
        danger
        busy={deleteBusy}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  );
}
