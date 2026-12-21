import { ObjectId } from 'mongodb';
import type { AppUser } from '@/lib/auth';
import { getDb } from '@/lib/db';

interface PlaylistOwnerDoc {
  applePlaylistId: string;
  ownerId: string;
  source: string;
  createdAt: Date;
  sharedWith?: string[];
}

export interface PlaylistAccess {
  ownerId: string;
  sharedWith: string[];
}

function toAccess(doc: PlaylistOwnerDoc): PlaylistAccess {
  return { ownerId: String(doc.ownerId), sharedWith: doc.sharedWith || [] };
}

export async function assignPlaylistOwner(
  applePlaylistId: string,
  ownerId: string,
  source = 'created'
): Promise<void> {
  const db = await getDb();
  await db.collection<PlaylistOwnerDoc>('playlists').updateOne(
    { applePlaylistId },
    {
      $setOnInsert: {
        applePlaylistId,
        ownerId: String(ownerId),
        source,
        createdAt: new Date(),
      },
    },
    { upsert: true }
  );
}

export async function getPlaylistAccess(
  applePlaylistId: string
): Promise<PlaylistAccess | null> {
  const db = await getDb();
  const doc = await db
    .collection<PlaylistOwnerDoc>('playlists')
    .findOne({ applePlaylistId });
  return doc ? toAccess(doc) : null;
}

export async function getPlaylistAccessMap(
  applePlaylistIds: string[]
): Promise<Map<string, PlaylistAccess>> {
  if (!applePlaylistIds.length) return new Map();
  const db = await getDb();
  const docs = await db
    .collection<PlaylistOwnerDoc>('playlists')
    .find({ applePlaylistId: { $in: applePlaylistIds } })
    .toArray();
  return new Map(docs.map(doc => [doc.applePlaylistId, toAccess(doc)]));
}

export async function setPlaylistAccess(
  applePlaylistId: string,
  userId: string,
  allowed: boolean,
  fallbackOwnerId: string
): Promise<string[]> {
  const db = await getDb();
  const collection = db.collection<PlaylistOwnerDoc>('playlists');
  if (allowed) {
    await collection.updateOne(
      { applePlaylistId },
      {
        $setOnInsert: {
          applePlaylistId,
          ownerId: fallbackOwnerId,
          source: 'shared',
          createdAt: new Date(),
        },
        $addToSet: { sharedWith: userId },
      },
      { upsert: true }
    );
  } else {
    await collection.updateOne(
      { applePlaylistId },
      { $pull: { sharedWith: userId } }
    );
  }
  const doc = await collection.findOne({ applePlaylistId });
  return doc?.sharedWith || [];
}

export async function resolveUsernames(
  ids: string[]
): Promise<Map<string, string>> {
  const valid = [...new Set(ids)].filter(id => ObjectId.isValid(id));
  if (!valid.length) return new Map();
  const db = await getDb();
  const users = await db
    .collection('users')
    .find({ _id: { $in: valid.map(id => new ObjectId(id)) } })
    .toArray();
  return new Map(users.map(u => [u._id.toString(), u.username as string]));
}

export async function removePlaylistOwner(
  applePlaylistId: string
): Promise<void> {
  const db = await getDb();
  await db
    .collection<PlaylistOwnerDoc>('playlists')
    .deleteOne({ applePlaylistId });
}

export async function canAccessPlaylist(
  user: AppUser,
  applePlaylistId: string
): Promise<boolean> {
  if (user.role === 'admin') return true;
  const access = await getPlaylistAccess(applePlaylistId);
  if (!access) return false;
  return access.ownerId === user.id || access.sharedWith.includes(user.id);
}

export async function canManagePlaylist(
  user: AppUser,
  applePlaylistId: string
): Promise<boolean> {
  if (user.role === 'admin') return true;
  const access = await getPlaylistAccess(applePlaylistId);
  return Boolean(access && access.ownerId === user.id);
}
