import { NextRequest, NextResponse } from 'next/server';
import { authenticate, createSession, setSessionCookie } from '@/lib/auth';
import {
  checkLoginRateLimit,
  clearLoginFailures,
  recordLoginFailure,
} from '@/lib/rate-limit';

function clientKey(request: NextRequest, username: string): string {
  const forwarded = request.headers.get('x-forwarded-for') || '';
  const ip =
    forwarded.split(',')[0].trim() ||
    request.headers.get('x-real-ip') ||
    'local';
  return `${ip}:${username.trim().toLowerCase()}`;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      username?: string;
      password?: string;
    };
    const username = String(body.username || '');
    const password = String(body.password || '');
    const key = clientKey(request, username);
    const limit = checkLoginRateLimit(key);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Too many login attempts. Try again later.' },
        {
          status: 429,
          headers: { 'Retry-After': String(limit.retryAfterSeconds) },
        }
      );
    }
    const user = await authenticate(username, password);
    if (!user) {
      recordLoginFailure(key);
      return NextResponse.json(
        { error: 'Invalid username or password' },
        { status: 401 }
      );
    }
    clearLoginFailures(key);
    const token = await createSession(user.id);
    const response = NextResponse.json({ user });
    setSessionCookie(response, token);
    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
