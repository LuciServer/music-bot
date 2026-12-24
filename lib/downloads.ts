import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db';

export interface DownloadRecord {
  jobId: string;
  ownerId: string;
  url: string;
  title?: string;
  artist?: string;
  kind?: string;
  state: string;
  progress: number;
  done: boolean;
  ok: boolean;
  message: string;
  out_dir: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface DownloadView {
  jobId: string;
  ownerId: string;
  ownerUsername?: string;
  url: string;
  title: string | null;
  artist: string | null;
  kind: string | null;
  state: string;
  progress: number;
  done: boolean;
  ok: boolean;
  message: string;
  outDir: string;
  createdAt: string;
  updatedAt: string;
}

function toView(doc: DownloadRecord, ownerUsername?: string): DownloadView {
  return {
    jobId: doc.jobId,
    ownerId: doc.ownerId,
    ownerUsername,
    url: doc.url,
    title: doc.title || null,
    artist: doc.artist || null,
    kind: doc.kind || null,
    state: doc.state || 'Queued',
    progress: Number(doc.progress || 0),
    done: Boolean(doc.done),
    ok: Boolean(doc.ok),
    message: doc.message || '',
    outDir: doc.out_dir || '',
    createdAt:
      doc.createdAt instanceof Date
        ? doc.createdAt.toISOString()
        : String(doc.createdAt || ''),
    updatedAt:
      doc.updatedAt instanceof Date
        ? doc.updatedAt.toISOString()
        : String(doc.updatedAt || ''),
  };
}

export async function createDownload(input: {
  jobId: string;
  ownerId: string;
  url: string;
  title?: string;
  artist?: string;
  kind?: string;
}): Promise<void> {
  const db = await getDb();
  const now = new Date();
  await db.collection<DownloadRecord>('downloads').insertOne({
    jobId: input.jobId,
    ownerId: input.ownerId,
    url: input.url,
    title: input.title || undefined,
    artist: input.artist || undefined,
    kind: input.kind || undefined,
    state: 'Queued',
    progress: 0,
    done: false,
    ok: false,
    message: '',
    out_dir: '',
    createdAt: now,
    updatedAt: now,
  });
}

export async function deleteDownload(jobId: string): Promise<void> {
  const db = await getDb();
  await db.collection('downloads').deleteOne({ jobId });
}

export async function getDownload(
  jobId: string
): Promise<DownloadRecord | null> {
  const db = await getDb();
  const doc = await db
    .collection<DownloadRecord>('downloads')
    .findOne({ jobId });
  return doc ? { ...doc } : null;
}

export async function updateDownload(
  jobId: string,
  fields: Partial<
    Pick<
      DownloadRecord,
      'state' | 'progress' | 'done' | 'ok' | 'message' | 'out_dir'
    >
  >
): Promise<void> {
  const db = await getDb();
  await db
    .collection<DownloadRecord>('downloads')
    .updateOne({ jobId }, { $set: { ...fields, updatedAt: new Date() } });
}

export async function listDownloads(
  userId: string,
  isAdmin: boolean
): Promise<DownloadView[]> {
  const db = await getDb();
  const filter = isAdmin ? {} : { ownerId: userId };
  const docs = await db
    .collection<DownloadRecord>('downloads')
    .find(filter)
    .sort({ createdAt: -1 })
    .limit(100)
    .toArray();
  let usernames = new Map<string, string>();
  if (isAdmin) {
    const ids = [...new Set(docs.map(doc => doc.ownerId))]
      .filter(id => ObjectId.isValid(id))
      .map(id => new ObjectId(id));
    if (ids.length) {
      const users = await db
        .collection('users')
        .find({ _id: { $in: ids } })
        .toArray();
      usernames = new Map(
        users.map(u => [u._id.toString(), u.username as string])
      );
    }
  }
  return docs.map(doc => toView(doc, usernames.get(doc.ownerId)));
}
