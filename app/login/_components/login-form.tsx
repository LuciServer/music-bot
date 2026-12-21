'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2Icon } from 'lucide-react';
import Input from '@/components/atoms/input';
import PasswordInput from '@/components/atoms/password-input';
import { Button } from '@/components/ui/button';

const LoginForm = () => {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/me', { cache: 'no-store' })
      .then(res => {
        if (res.ok && !cancelled) router.replace('/');
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || checking) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Authentication failed');
      router.replace('/');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className="mb-3 mt-2 font-display text-[clamp(2.2rem,6vw,3.6rem)] leading-[0.98] font-extrabold tracking-[-0.03em] [font-variation-settings:'wdth'_78]">
        Sign <span className='text-lemon'>in</span>
      </h1>
      {checking ? (
        <div
          className='flex min-h-[30vh] flex-col items-center justify-center gap-3 py-6 text-[0.95rem] text-paper/75'
          role='status'
          aria-live='polite'
        >
          <Loader2Icon className='size-8 animate-spin text-lemon' />
          <span>Loading…</span>
        </div>
      ) : (
        <div className='mt-5 w-full min-w-[324px] max-w-[420px] rounded-2xl border border-paper/10 bg-ink p-5 shadow-[0_20px_50px_rgba(5,8,60,0.35)]'>
          <form className='grid gap-2.5' onSubmit={onSubmit}>
            <label htmlFor='username' className='text-sm text-paper/75'>
              Username
            </label>
            <Input
              id='username'
              name='username'
              type='text'
              autoComplete='username'
              value={username}
              onChange={event => setUsername(event.target.value)}
              required
              disabled={busy}
              autoFocus
            />
            <label htmlFor='password' className='text-sm text-paper/75'>
              Password
            </label>
            <PasswordInput
              id='password'
              name='password'
              autoComplete='current-password'
              value={password}
              onChange={event => setPassword(event.target.value)}
              required
              disabled={busy}
            />
            <Button className='mt-1.5 h-11' type='submit' disabled={busy}>
              {busy ? <Loader2Icon className='size-4 animate-spin' /> : null}
              {busy ? 'Please wait' : 'Sign in'}
            </Button>
          </form>
          {error ? (
            <p className='mt-4 rounded-xl border border-red-400/40 bg-red-400/15 px-4 py-3.5 break-words'>
              {error}
            </p>
          ) : null}
        </div>
      )}
    </>
  );
};

export default LoginForm;
