import crypto from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "./db.js";
import { hashPassword, verifyPassword } from "./passwords.js";

export const SESSION_COOKIE = "music_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function publicUser(doc) {
  return {
    id: doc._id.toString(),
    username: doc.username,
    role: doc.role === "admin" ? "admin" : "member",
  };
}

export async function userCount() {
  const db = await getDb();
  return db.collection("users").countDocuments();
}

export async function createUser(username, password, role = "member") {
  const db = await getDb();
  const doc = {
    username: String(username || "").trim(),
    passwordHash: await hashPassword(password),
    role: role === "admin" ? "admin" : "member",
    disabled: false,
    createdAt: new Date(),
  };
  if (!doc.username) throw new Error("Username is required");
  const result = await db.collection("users").insertOne(doc);
  return publicUser({ ...doc, _id: result.insertedId });
}

export async function authenticate(username, password) {
  const db = await getDb();
  const user = await db
    .collection("users")
    .findOne({ username: String(username || "").trim() });
  if (!user || user.disabled) return null;
  if (!(await verifyPassword(password, user.passwordHash))) return null;
  return publicUser(user);
}

export async function createSession(userId) {
  const db = await getDb();
  const token = crypto.randomBytes(32).toString("base64url");
  await db.collection("sessions").insertOne({
    tokenHash: hashToken(token),
    userId: new ObjectId(userId),
    expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    createdAt: new Date(),
  });
  return token;
}

export async function destroySession(token) {
  if (!token) return;
  const db = await getDb();
  await db.collection("sessions").deleteOne({ tokenHash: hashToken(token) });
}

export function setSessionCookie(response, token) {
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

export function clearSessionCookie(response) {
  response.cookies.set({ name: SESSION_COOKIE, value: "", path: "/", maxAge: 0 });
}

async function userFromToken(token) {
  const db = await getDb();
  const session = await db.collection("sessions").findOne({
    tokenHash: hashToken(token),
    expiresAt: { $gt: new Date() },
  });
  if (!session) return null;
  const user = await db.collection("users").findOne({ _id: session.userId });
  if (!user || user.disabled) return null;
  return publicUser(user);
}

export async function getSessionUser(request) {
  const token = request?.cookies?.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return userFromToken(token);
}

export async function getCurrentUser() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return userFromToken(token);
}

export async function requirePageUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function authorize(request, { admin = false } = {}) {
  const user = await getSessionUser(request);
  if (!user) {
    return {
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  if (admin && user.role !== "admin") {
    return {
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    };
  }
  return { user };
}
