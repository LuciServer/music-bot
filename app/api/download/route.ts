import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { authorize } from '@/lib/auth';
import { startDownload } from '@/lib/downloader';
import { createDownload, deleteDownload } from '@/lib/downloads';

export async function POST(request: NextRequest) {
  const { user, response } = await authorize(request);
  if (response) return response;
  try {
    const body = (await request.json()) as {
      url?: unknown;
      title?: unknown;
      artist?: unknown;
      kind?: unknown;
    };
    if (typeof body.url !== 'string') throw new Error('missing url');
    const url = body.url;
    const data = {
      ownerId: user.id,
      url,
      title: body.title ? String(body.title) : undefined,
      artist: body.artist ? String(body.artist) : undefined,
      kind: body.kind ? String(body.kind) : undefined,
    };
    const id = crypto.randomUUID();
    await createDownload({ jobId: id, ...data });
    let startedId: string;
    try {
      startedId = await startDownload(url, id);
    } catch (err) {
      await deleteDownload(id).catch(() => {});
      throw err;
    }
    if (startedId && startedId !== id) {
      // Older downloader ignored the supplied id; re-key the record to track it.
      await deleteDownload(id).catch(() => {});
      await createDownload({ jobId: startedId, ...data });
      return NextResponse.json({ id: startedId }, { status: 202 });
    }
    return NextResponse.json({ id }, { status: 202 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
