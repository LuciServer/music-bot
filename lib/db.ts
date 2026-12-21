import { Db, MongoClient } from "mongodb";

const DB_NAME = process.env.MONGODB_DB || "music_bot";

type GlobalMongo = typeof globalThis & {
  __musicMongoClient?: MongoClient;
};

let indexesReady: Promise<void> | null = null;

function getClient(): MongoClient {
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is not set");
  }
  const g = globalThis as GlobalMongo;
  if (!g.__musicMongoClient) {
    g.__musicMongoClient = new MongoClient(process.env.MONGODB_URI, {
      maxPoolSize: 10,
    });
  }
  return g.__musicMongoClient;
}

async function ensureIndexes(db: Db): Promise<void> {
  await db.collection("users").createIndex({ username: 1 }, { unique: true });
  await db.collection("sessions").createIndex({ tokenHash: 1 }, { unique: true });
  await db
    .collection("sessions")
    .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await db
    .collection("playlists")
    .createIndex({ applePlaylistId: 1 }, { unique: true });
  await db.collection("playlists").createIndex({ ownerId: 1 });
  await db.collection("downloads").createIndex({ jobId: 1 }, { unique: true });
  await db
    .collection("downloads")
    .createIndex({ ownerId: 1, createdAt: -1 });
}

export async function getDb(): Promise<Db> {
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
