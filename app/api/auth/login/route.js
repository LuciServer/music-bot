import { NextResponse } from "next/server";
import { authenticate, createSession, setSessionCookie } from "../../../../lib/auth";

export async function POST(request) {
  try {
    const body = await request.json();
    const user = await authenticate(body.username, body.password);
    if (!user) {
      return NextResponse.json(
        { error: "Invalid username or password" },
        { status: 401 },
      );
    }
    const token = await createSession(user.id);
    const response = NextResponse.json({ user });
    setSessionCookie(response, token);
    return response;
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
