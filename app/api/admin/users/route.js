import { NextResponse } from "next/server";
import { authorize, createUser } from "../../../../lib/auth";
import { getDb } from "../../../../lib/db";

export async function GET(request) {
  const { response } = await authorize(request, { admin: true });
  if (response) return response;
  try {
    const db = await getDb();
    const users = await db
      .collection("users")
      .find({}, { projection: { passwordHash: 0 } })
      .sort({ username: 1 })
      .toArray();
    return NextResponse.json({
      users: users.map((u) => ({
        id: u._id.toString(),
        username: u.username,
        role: u.role === "admin" ? "admin" : "member",
        disabled: Boolean(u.disabled),
        createdAt: u.createdAt,
      })),
    });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  const { response } = await authorize(request, { admin: true });
  if (response) return response;
  try {
    const body = await request.json();
    const username = String(body.username || "").trim();
    const password = String(body.password || "");
    const role = body.role === "admin" ? "admin" : "member";
    if (!username || password.length < 6) {
      throw new Error("Username and a 6+ character password are required");
    }
    const user = await createUser(username, password, role);
    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    const status = err?.code === 11000 ? 409 : 400;
    const message = err?.code === 11000 ? "Username already exists" : err.message;
    return NextResponse.json({ error: message }, { status });
  }
}
