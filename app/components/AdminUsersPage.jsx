"use client";

import { useCallback, useEffect, useState } from "react";
import ConfirmDialog from "./ConfirmDialog";
import Input from "./Input";
import Select from "./Select";
import { useToast } from "./Toast";

export default function AdminUsersPage() {
  const toast = useToast();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("member");
  const [busy, setBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/users", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load users");
      setUsers(data.users);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function onCreate(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, role }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not create user");
      toast(`User "${data.user.username}" created`, "success");
      setUsername("");
      setPassword("");
      setRole("member");
      await load();
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function updateUser(id, patch) {
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not update user");
      toast("User updated", "success");
      await load();
    } catch (err) {
      toast(err.message, "error");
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
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not delete user");
      toast(`User "${pendingDelete.username}" deleted`, "success");
      setPendingDelete(null);
      await load();
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <>
      <h1>
        Manage <span className="accent">users</span>
      </h1>
      {error ? <p className="error-card">{error}</p> : null}

      <h2>New user</h2>
      <form className="inline-form" onSubmit={onCreate}>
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
          name="role"
          value={role}
          onChange={(event) => setRole(event.target.value)}
          disabled={busy}
          aria-label="Role"
        >
          <option value="member">Member</option>
          <option value="admin">Admin</option>
        </Select>
        <button className="btn" type="submit" disabled={busy}>
          {busy ? <span className="spinner" aria-hidden="true" /> : null}
          {busy ? "Creating" : "Create user"}
        </button>
      </form>

      <h2>Users ({users.length})</h2>
      {loading ? (
        <div className="loading" role="status" aria-live="polite">
          <span className="spinner spinner-lg" aria-hidden="true" />
          <span>Loading…</span>
        </div>
      ) : (
        <ul className="items">
          {users.map((u) => (
            <li className="item" key={u.id}>
              <div className="meta">
                <strong>{u.username}</strong>
                <small>
                  {u.role} · {u.disabled ? "disabled" : "active"}
                </small>
              </div>
              <div className="user-actions">
                <Select
                  value={u.role}
                  onChange={(event) =>
                    updateUser(u.id, { role: event.target.value })
                  }
                  aria-label={`Role for ${u.username}`}
                >
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                </Select>
                <button
                  className="btn"
                  type="button"
                  onClick={() => updateUser(u.id, { disabled: !u.disabled })}
                >
                  {u.disabled ? "Enable" : "Disable"}
                </button>
                <button
                  className="btn danger"
                  type="button"
                  onClick={() => setPendingDelete(u)}
                >
                  Delete
                </button>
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
