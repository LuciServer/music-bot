import { getDb } from "./db.js";

export async function assignPlaylistOwner(
  applePlaylistId,
  ownerId,
  source = "created",
) {
  const db = await getDb();
  await db.collection("playlists").updateOne(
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

export async function getPlaylistOwner(applePlaylistId) {
  const db = await getDb();
  const doc = await db.collection("playlists").findOne({ applePlaylistId });
  return doc ? String(doc.ownerId) : null;
}

export async function getPlaylistOwners(applePlaylistIds) {
  if (!applePlaylistIds.length) return new Map();
  const db = await getDb();
  const docs = await db
    .collection("playlists")
    .find({ applePlaylistId: { $in: applePlaylistIds } })
    .toArray();
  return new Map(docs.map((doc) => [doc.applePlaylistId, String(doc.ownerId)]));
}

export async function removePlaylistOwner(applePlaylistId) {
  const db = await getDb();
  await db.collection("playlists").deleteOne({ applePlaylistId });
}

export async function canAccessPlaylist(user, applePlaylistId) {
  if (user.role === "admin") return true;
  const ownerId = await getPlaylistOwner(applePlaylistId);
  return ownerId === user.id;
}
