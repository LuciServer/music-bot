'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Loader2Icon, ShieldIcon } from 'lucide-react';
import ConfirmDialog from '@/components/molecules/confirm-dialog';
import Input from '@/components/atoms/input';
import PasswordInput from '@/components/atoms/password-input';
import { useToast } from '@/hooks/use-toast';
import { useScrollRestoration } from '@/hooks/use-scroll-restoration';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

interface UserRow {
  id: string;
  username: string;
  role: 'admin' | 'user';
  disabled: boolean;
}

export default function AdminUsersPage() {
  const toast = useToast();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<UserRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [resetTarget, setResetTarget] = useState<UserRow | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  useScrollRestoration('/admin/users', !loading);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/users', { cache: 'no-store' });
      const data = (await res.json()) as { users?: UserRow[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not load users');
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
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = (await res.json()) as {
        user?: { username: string };
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Could not create user');
      toast(`User "${data.user?.username || username}" created`, 'success');
      setUsername('');
      setPassword('');
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function updateUser(id: string, patch: Record<string, unknown>) {
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not update user');
      toast('User updated', 'success');
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error');
    }
  }

  async function confirmDelete() {
    if (!pendingDelete || deleteBusy) return;
    setDeleteBusy(true);
    try {
      const res = await fetch(
        `/api/admin/users/${encodeURIComponent(pendingDelete.id)}`,
        { method: 'DELETE' }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not delete user');
      toast(`User "${pendingDelete.username}" deleted`, 'success');
      setPendingDelete(null);
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setDeleteBusy(false);
    }
  }

  async function confirmResetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resetTarget || resetBusy) return;
    if (resetPassword.length < 6) {
      toast('Password must be at least 6 characters', 'error');
      return;
    }
    setResetBusy(true);
    try {
      const res = await fetch(
        `/api/admin/users/${encodeURIComponent(resetTarget.id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: resetPassword }),
        }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not reset password');
      toast(`Password reset for "${resetTarget.username}"`, 'success');
      setResetTarget(null);
      setResetPassword('');
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setResetBusy(false);
    }
  }

  return (
    <>
      <h1 className="mb-3 mt-4 font-display text-[clamp(2.2rem,6vw,3.6rem)] leading-[0.98] font-extrabold tracking-[-0.03em] [font-variation-settings:'wdth'_78]">
        Manage <span className='text-lemon'>users</span>
      </h1>
      {error ? (
        <p className='mt-4 rounded-xl border border-red-400/40 bg-red-400/15 px-4 py-3.5 break-words'>
          {error}
        </p>
      ) : null}

      <h2 className='mb-2.5 mt-7 font-display text-lg font-bold text-lemon'>
        New user
      </h2>
      <form
        className='flex flex-wrap gap-2.5 [&_input]:max-w-[280px]'
        onSubmit={onCreate}
      >
        <Input
          name='username'
          type='text'
          placeholder='Username'
          value={username}
          onChange={event => setUsername(event.target.value)}
          required
          disabled={busy}
        />
        <PasswordInput
          name='password'
          placeholder='Password (6+ chars)'
          value={password}
          onChange={event => setPassword(event.target.value)}
          required
          minLength={6}
          disabled={busy}
          wrapperClassName='max-w-[280px]'
        />
        <Button type='submit' disabled={busy} className='h-11'>
          {busy ? <Loader2Icon className='size-4 animate-spin' /> : null}
          {busy ? 'Creating' : 'Create user'}
        </Button>
      </form>

      <h2 className='mb-2.5 mt-7 font-display text-lg font-bold text-lemon'>
        Users ({users.length})
      </h2>
      {loading ? (
        <div
          className='flex min-h-[30vh] flex-col items-center justify-center gap-3 py-6 text-[0.95rem] text-paper/75'
          role='status'
          aria-live='polite'
        >
          <Loader2Icon className='size-8 animate-spin text-lemon' />
          <span>Loading…</span>
        </div>
      ) : (
        <div className='max-w-3xl overflow-hidden rounded-2xl border border-paper/10 bg-ink/60'>
          <Table className='table-fixed'>
            <TableHeader>
              <TableRow className='border-paper/10 hover:bg-transparent'>
                <TableHead className='h-10 px-4 text-[0.65rem] font-semibold tracking-[0.16em] text-paper/40 uppercase'>
                  User
                </TableHead>
                <TableHead className='h-10 w-[320px] px-4 text-right text-[0.65rem] font-semibold tracking-[0.16em] text-paper/40 uppercase max-sm:w-[150px]'>
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map(u => (
                <TableRow
                  key={u.id}
                  className='border-paper/[0.06] hover:bg-paper/[0.05]'
                >
                  <TableCell className='px-4 py-2.5'>
                    <div className='flex min-w-0 items-center gap-3'>
                      <div
                        className={`grid size-9 shrink-0 place-items-center rounded-full text-xs font-bold ${
                          u.role === 'admin'
                            ? 'bg-lemon/20 text-lemon'
                            : 'bg-blue-deep text-paper/80'
                        }`}
                      >
                        {u.username.slice(0, 1).toUpperCase()}
                      </div>
                      <div className='grid min-w-0'>
                        <strong className='truncate text-sm font-semibold'>
                          {u.username}
                        </strong>
                        <small className='truncate text-xs text-paper/55'>
                          {u.role === 'admin'
                            ? 'Admin · managed via .env'
                            : 'User'}{' '}
                          · {u.disabled ? 'disabled' : 'active'}
                        </small>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className='w-[320px] px-4 py-2.5 text-right whitespace-normal max-sm:w-[150px]'>
                    {u.role === 'admin' ? (
                      <span className='inline-flex items-center gap-1.5 rounded-full bg-lemon/15 px-2.5 py-1 text-xs font-semibold text-lemon'>
                        <ShieldIcon className='size-3.5' />
                        Admin
                      </span>
                    ) : (
                      <div className='flex flex-wrap items-center justify-end gap-2'>
                        <Button
                          variant='outline'
                          size='sm'
                          type='button'
                          onClick={() => {
                            setResetTarget(u);
                            setResetPassword('');
                          }}
                        >
                          Reset password
                        </Button>
                        <Button
                          variant='outline'
                          size='sm'
                          type='button'
                          onClick={() =>
                            updateUser(u.id, { disabled: !u.disabled })
                          }
                        >
                          {u.disabled ? 'Enable' : 'Disable'}
                        </Button>
                        <Button
                          variant='destructive'
                          size='sm'
                          type='button'
                          onClick={() => setPendingDelete(u)}
                        >
                          Delete
                        </Button>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog
        open={Boolean(resetTarget)}
        onOpenChange={open => {
          if (!open && !resetBusy) {
            setResetTarget(null);
            setResetPassword('');
          }
        }}
      >
        <DialogContent className='gap-4 rounded-2xl border-paper/15 bg-ink p-5 text-paper shadow-[0_30px_70px_rgba(5,8,60,0.6)]'>
          <DialogHeader>
            <DialogTitle className='font-display text-lg font-bold'>
              Reset password
            </DialogTitle>
            <DialogDescription className='text-paper/80'>
              Set a new password for {resetTarget?.username}.
            </DialogDescription>
          </DialogHeader>
          <form className='grid gap-2.5' onSubmit={confirmResetPassword}>
            <PasswordInput
              placeholder='New password (6+ chars)'
              autoComplete='new-password'
              value={resetPassword}
              onChange={event => setResetPassword(event.target.value)}
              required
              minLength={6}
              disabled={resetBusy}
            />
            <DialogFooter>
              <Button
                variant='outline'
                type='button'
                onClick={() => {
                  setResetTarget(null);
                  setResetPassword('');
                }}
                disabled={resetBusy}
              >
                Cancel
              </Button>
              <Button type='submit' disabled={resetBusy}>
                {resetBusy ? (
                  <Loader2Icon className='size-4 animate-spin' />
                ) : null}
                {resetBusy ? 'Resetting' : 'Reset password'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title='Delete user'
        message={
          pendingDelete
            ? `Delete "${pendingDelete.username}"? Their playlists stay in Apple Music but become admin-only.`
            : ''
        }
        confirmLabel='Delete user'
        busyLabel='Deleting'
        danger
        busy={deleteBusy}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  );
}
