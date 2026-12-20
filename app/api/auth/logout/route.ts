import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE,
  clearSessionCookie,
  destroySession,
} from "../../../../lib/auth";

export async function POST(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  try {
    await destroySession(token);
  } catch {
    // Still clear the cookie even if the DB is unavailable.
  }
  const response = NextResponse.json({ ok: true });
  clearSessionCookie(response);
  return response;
}
