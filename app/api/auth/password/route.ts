import crypto from "node:crypto";
import { ObjectId } from "mongodb";
import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, authorize } from "../../../../lib/auth";
import { getDb } from "../../../../lib/db";
import { hashPassword, verifyPassword } from "../../../../lib/passwords";

export async function POST(request: NextRequest) {
  const { user, response } = await authorize(request);
  if (response) return response;
  try {
    const body = (await request.json()) as {
      currentPassword?: unknown;
      newPassword?: unknown;
    };
    const currentPassword = String(body.currentPassword || "");
    const newPassword = String(body.newPassword || "");
    if (newPassword.length < 6) {
      throw new Error("New password must be at least 6 characters");
    }
    const db = await getDb();
    const _id = new ObjectId(user.id);
    const doc = await db.collection("users").findOne({ _id });
    if (!doc) throw new Error("User not found");
    if (!(await verifyPassword(currentPassword, doc.passwordHash as string))) {
      throw new Error("Current password is incorrect");
    }
    const token = request.cookies.get(SESSION_COOKIE)?.value;
    const currentHash = token
      ? crypto.createHash("sha256").update(token).digest("hex")
      : "";
    await db
      .collection("users")
      .updateOne(
        { _id },
        { $set: { passwordHash: await hashPassword(newPassword) } },
      );
    await db
      .collection("sessions")
      .deleteMany({ userId: _id, tokenHash: { $ne: currentHash } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
