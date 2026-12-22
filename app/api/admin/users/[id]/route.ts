import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { authorize } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { hashPassword } from '@/lib/passwords';

function parseId(id: string): ObjectId {
  if (!ObjectId.isValid(id)) throw new Error('Invalid user id');
  return new ObjectId(id);
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { response } = await authorize(request, { admin: true });
  if (response) return response;
  try {
    const { id } = await params;
    const _id = parseId(id);
    const body = (await request.json()) as {
      role?: unknown;
      disabled?: unknown;
      password?: unknown;
    };
    const db = await getDb();
    const target = await db.collection('users').findOne({ _id });
    if (!target) throw new Error('User not found');
    if (target.role === 'admin') {
      throw new Error('Admin accounts are managed via .env');
    }
    if (body.role !== undefined) {
      throw new Error('Roles are managed via .env');
    }
    const update: Record<string, unknown> = {};
    if (typeof body.disabled === 'boolean') update.disabled = body.disabled;
    if (body.password) {
      if (String(body.password).length < 6) {
        throw new Error('Password must be at least 6 characters');
      }
      update.passwordHash = await hashPassword(String(body.password));
    }
    if (!Object.keys(update).length) throw new Error('Nothing to update');
    await db.collection('users').updateOne({ _id }, { $set: update });
    if (update.disabled === true || update.passwordHash) {
      await db.collection('sessions').deleteMany({ userId: _id });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { response } = await authorize(request, { admin: true });
  if (response) return response;
  try {
    const { id } = await params;
    const _id = parseId(id);
    const db = await getDb();
    const target = await db.collection('users').findOne({ _id });
    if (!target) throw new Error('User not found');
    if (target.role === 'admin') {
      throw new Error('Admin accounts cannot be deleted');
    }
    await db.collection('users').deleteOne({ _id });
    await db.collection('sessions').deleteMany({ userId: _id });
    const sharedId = _id.toString();
    await db
      .collection<{ sharedWith?: string[] }>('playlists')
      .updateMany(
        { sharedWith: sharedId },
        { $pull: { sharedWith: sharedId } }
      );
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
