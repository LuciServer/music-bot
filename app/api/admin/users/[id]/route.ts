import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { authorize } from "../../../../../lib/auth";
import { getDb } from "../../../../../lib/db";
import { hashPassword } from "../../../../../lib/passwords";

function parseId(id: string): ObjectId {
  if (!ObjectId.isValid(id)) throw new Error("Invalid user id");
  return new ObjectId(id);
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, response } = await authorize(request, { admin: true });
  if (response) return response;
  try {
    const { id } = await params;
    const _id = parseId(id);
    const body = (await request.json()) as {
      role?: unknown;
      disabled?: unknown;
      password?: unknown;
    };
    const update: Record<string, unknown> = {};
    if (body.role === "admin" || body.role === "member") update.role = body.role;
    if (typeof body.disabled === "boolean") update.disabled = body.disabled;
    if (body.password) {
      if (String(body.password).length < 6) {
        throw new Error("Password must be at least 6 characters");
      }
      update.passwordHash = await hashPassword(String(body.password));
    }
    if (!Object.keys(update).length) throw new Error("Nothing to update");
    if (
      user.id === _id.toString() &&
      (update.disabled === true || update.role === "member")
    ) {
      throw new Error("Cannot demote or disable your own admin account");
    }
    const db = await getDb();
    await db.collection("users").updateOne({ _id }, { $set: update });
    if (update.disabled === true) {
      await db.collection("sessions").deleteMany({ userId: _id });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, response } = await authorize(request, { admin: true });
  if (response) return response;
  try {
    const { id } = await params;
    const _id = parseId(id);
    if (user.id === _id.toString()) {
      throw new Error("Cannot delete your own account");
    }
    const db = await getDb();
    await db.collection("users").deleteOne({ _id });
    await db.collection("sessions").deleteMany({ userId: _id });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
