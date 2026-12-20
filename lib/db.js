import { MongoClient } from "mongodb";

const DB_NAME = process.env.MONGODB_DB || "music_bot";

let indexesReady = null;

function getClient() {
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is not set");
  }
  if (!globalThis.__musicMongoClient) {
    globalThis.__musicMongoClient = new MongoClient(process.env.MONGODB_URI, {
      maxPoolSize: 10,
    });
  }
  return globalThis.__musicMongoClient;
}

async function ensureIndexes(db) {
  await db.collection("users").createIndex({ username: 1 }, { unique: true });
  await db.collection("sessions").createIndex({ tokenHash: 1 }, { unique: true });
  await db
    .collection("sessions")
    .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await db
    .collection("playlists")
    .createIndex({ applePlaylistId: 1 }, { unique: true });
  await db.collection("playlists").createIndex({ ownerId: 1 });
}

export async function getDb() {
  const client = getClient();
  await client.connect();
  const db = client.db(DB_NAME);
  if (!indexesReady) {
    indexesReady = ensureIndexes(db).catch((err) => {
      indexesReady = null;
      throw err;
    });
  }
  await indexesReady;
  return db;
}
