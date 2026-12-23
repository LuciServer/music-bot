import { NextRequest, NextResponse } from 'next/server';
import { authenticate, createSession, setSessionCookie } from '@/lib/auth';
import {
  checkLoginRateLimit,
  clearLoginFailures,
  recordLoginFailure,
} from '@/lib/rate-limit';

function clientIp(request: NextRequest): string | null {
  if (process.env.TRUST_PROXY !== '1') return null;
  const forwarded = request.headers.get('x-forwarded-for') || '';
  const raw =
    forwarded.split(',')[0].trim() ||
    request.headers.get('x-real-ip')?.trim() ||
    '';
  return /^[0-9a-fA-F:.,_-]{1,64}$/.test(raw) ? raw : null;
}

function rateLimitKeys(
  request: NextRequest,
  username: string
): { key: string; maxAttempts: number }[] {
  const name = username.trim().toLowerCase();
  const ip = clientIp(request);
  if (!ip) {
    // Without a trusted proxy there is no spoof-resistant client identity, so
    // cap by username only. 20 attempts bounds brute force while making a
    // trivially easy 5-attempt account lockout impossible.
    return [{ key: `user:${name}`, maxAttempts: 20 }];
  }
  return [
    { key: `client:${ip}:${name}`, maxAttempts: 5 },
    { key: `client:${ip}`, maxAttempts: 20 },
    // Higher global cap stops distributed brute force without easy lockout.
    { key: `user:${name}`, maxAttempts: 20 },
  ];
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      username?: string;
      password?: string;
    };
    const username = String(body.username || '');
    const password = String(body.password || '');
    const limits = rateLimitKeys(request, username);
    let retryAfter = 0;
    for (const { key, maxAttempts } of limits) {
      const limit = checkLoginRateLimit(key, Date.now(), maxAttempts);
      if (!limit.allowed) {
        retryAfter = Math.max(retryAfter, limit.retryAfterSeconds);
      }
    }
    if (retryAfter > 0) {
      return NextResponse.json(
        { error: 'Too many login attempts. Try again later.' },
        { status: 429, headers: { 'Retry-After': String(retryAfter) } }
      );
    }
    const user = await authenticate(username, password);
    if (!user) {
      for (const { key } of limits) recordLoginFailure(key);
      return NextResponse.json(
        { error: 'Invalid username or password' },
        { status: 401 }
      );
    }
    for (const { key } of limits) clearLoginFailures(key);
    const token = await createSession(user.id);
    const response = NextResponse.json({ user });
    setSessionCookie(response, token);
    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
