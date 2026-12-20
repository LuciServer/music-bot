import type { AppUser } from "./auth";
import { getDb } from "./db";

interface PlaylistOwnerDoc {
  applePlaylistId: string;
  ownerId: string;
  source: string;
  createdAt: Date;
}

export async function assignPlaylistOwner(
  applePlaylistId: string,
  ownerId: string,
  source = "created",
): Promise<void> {
  const db = await getDb();
  await db.collection<PlaylistOwnerDoc>("playlists").updateOne(
    { applePlaylistId },
    {
      $setOnInsert: {
        applePlaylistId,
        ownerId: String(ownerId),
        source,
        createdAt: new Date(),
      },
    },
    { upsert: true },
  );
}

export async function getPlaylistOwner(
  applePlaylistId: string,
): Promise<string | null> {
  const db = await getDb();
  const doc = await db
    .collection<PlaylistOwnerDoc>("playlists")
    .findOne({ applePlaylistId });
  return doc ? String(doc.ownerId) : null;
}

export async function getPlaylistOwners(
  applePlaylistIds: string[],
): Promise<Map<string, string>> {
  if (!applePlaylistIds.length) return new Map();
  const db = await getDb();
  const docs = await db
    .collection<PlaylistOwnerDoc>("playlists")
    .find({ applePlaylistId: { $in: applePlaylistIds } })
    .toArray();
  return new Map(docs.map((doc) => [doc.applePlaylistId, String(doc.ownerId)]));
}

export async function removePlaylistOwner(
  applePlaylistId: string,
): Promise<void> {
  const db = await getDb();
  await db
    .collection<PlaylistOwnerDoc>("playlists")
    .deleteOne({ applePlaylistId });
}

export async function canAccessPlaylist(
  user: AppUser,
  applePlaylistId: string,
): Promise<boolean> {
  if (user.role === "admin") return true;
  const ownerId = await getPlaylistOwner(applePlaylistId);
  return ownerId === user.id;
}
