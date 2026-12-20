import crypto from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "./db";
import { hashPassword, verifyPassword } from "./passwords";

export const SESSION_COOKIE = "music_session";
export type Role = "admin" | "member";

export interface AppUser {
  id: string;
  username: string;
  role: Role;
}

interface UserDoc {
  username: string;
  passwordHash: string;
  role: Role;
  disabled?: boolean;
  createdAt: Date;
}

interface SessionDoc {
  tokenHash: string;
  userId: ObjectId;
  expiresAt: Date;
  createdAt: Date;
}

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function publicUser(doc: {
  _id: ObjectId;
  username: string;
  role?: string;
}): AppUser {
  return {
    id: doc._id.toString(),
    username: doc.username,
    role: doc.role === "admin" ? "admin" : "member",
  };
}

export async function createUser(
  username: string,
  password: string,
  role: Role = "member",
): Promise<AppUser> {
  const db = await getDb();
  const doc: UserDoc = {
    username: String(username || "").trim(),
    passwordHash: await hashPassword(password),
    role: role === "admin" ? "admin" : "member",
    disabled: false,
    createdAt: new Date(),
  };
  if (!doc.username) throw new Error("Username is required");
  const result = await db.collection<UserDoc>("users").insertOne(doc);
  return publicUser({ ...doc, _id: result.insertedId });
}

export async function authenticate(
  username: string,
  password: string,
): Promise<AppUser | null> {
  const db = await getDb();
  const user = await db
    .collection<UserDoc>("users")
    .findOne({ username: String(username || "").trim() });
  if (!user || user.disabled) return null;
  if (!(await verifyPassword(password, user.passwordHash))) return null;
  return publicUser(user);
}

export async function createSession(userId: string): Promise<string> {
  const db = await getDb();
  const token = crypto.randomBytes(32).toString("base64url");
  const doc: SessionDoc = {
    tokenHash: hashToken(token),
    userId: new ObjectId(userId),
    expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    createdAt: new Date(),
  };
  await db.collection<SessionDoc>("sessions").insertOne(doc);
  return token;
}

export async function destroySession(token: string | undefined): Promise<void> {
  if (!token) return;
  const db = await getDb();
  await db
    .collection<SessionDoc>("sessions")
    .deleteOne({ tokenHash: hashToken(token) });
}

export function setSessionCookie(response: NextResponse, token: string): void {
  response.cookies.set({
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
    secure: process.env.COOKIE_SECURE === "1",
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set({ name: SESSION_COOKIE, value: "", path: "/", maxAge: 0 });
}

async function userFromToken(token: string): Promise<AppUser | null> {
  const db = await getDb();
  const session = await db
    .collection<SessionDoc>("sessions")
    .findOne({ tokenHash: hashToken(token), expiresAt: { $gt: new Date() } });
  if (!session) return null;
  const user = await db
    .collection<UserDoc>("users")
    .findOne({ _id: session.userId });
  if (!user || user.disabled) return null;
  return publicUser(user);
}

export async function getSessionUser(
  request: NextRequest,
): Promise<AppUser | null> {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return userFromToken(token);
}

export async function getCurrentUser(): Promise<AppUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return userFromToken(token);
}

export async function requirePageUser(): Promise<AppUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

type AuthResult =
  | { user: AppUser; response: null }
  | { user: null; response: NextResponse };

export async function authorize(
  request: NextRequest,
  { admin = false }: { admin?: boolean } = {},
): Promise<AuthResult> {
  const user = await getSessionUser(request);
  if (!user) {
    return {
      user: null,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  if (admin && user.role !== "admin") {
    return {
      user: null,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    };
  }
  return { user, response: null };
}
