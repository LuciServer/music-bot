import { NextResponse } from "next/server";
import {
  createSession,
  createUser,
  setSessionCookie,
  userCount,
} from "../../../../lib/auth";

export async function POST(request) {
  try {
    const body = await request.json();
    const username = String(body.username || "").trim();
    const password = String(body.password || "");
    if (!username || password.length < 6) {
      throw new Error("Username and a 6+ character password are required");
    }
    if ((await userCount()) > 0) {
      return NextResponse.json(
        { error: "Setup has already been completed" },
        { status: 409 },
      );
    }
    const user = await createUser(username, password, "admin");
    const token = await createSession(user.id);
    const response = NextResponse.json({ user }, { status: 201 });
    setSessionCookie(response, token);
    return response;
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
