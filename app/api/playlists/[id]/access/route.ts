import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { authorize } from "../../../../../lib/auth";
import { getDb } from "../../../../../lib/db";
import { getPlaylistAccess, setPlaylistAccess } from "../../../../../lib/ownership";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { response } = await authorize(request, { admin: true });
  if (response) return response;
  try {
    const { id } = await params;
    const access = await getPlaylistAccess(id);
    return NextResponse.json({ sharedWith: access?.sharedWith || [] });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, response } = await authorize(request, { admin: true });
  if (response) return response;
  try {
    const { id } = await params;
    const body = (await request.json()) as {
      userId?: unknown;
      allowed?: unknown;
    };
    const userId = String(body.userId || "").trim();
    if (!ObjectId.isValid(userId)) throw new Error("Invalid user id");
    const db = await getDb();
    const target = await db
      .collection("users")
      .findOne({ _id: new ObjectId(userId) });
    if (!target) throw new Error("User not found");
    if (target.role === "admin") {
      throw new Error("Admin accounts already have access");
    }
    const sharedWith = await setPlaylistAccess(
      id,
      userId,
      Boolean(body.allowed),
      user.id,
    );
    return NextResponse.json({ sharedWith });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
