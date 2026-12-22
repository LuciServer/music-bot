import { NextRequest, NextResponse } from 'next/server';
import { authorize } from '@/lib/auth';
import { getJob } from '@/lib/downloader';
import { getDownload, updateDownload } from '@/lib/downloads';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, response } = await authorize(request);
  if (response) return response;
  const { id } = await params;
  try {
    const record = await getDownload(id);
    if (!record) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    if (record.ownerId !== user.id && user.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const job = await getJob(id);
    await updateDownload(id, {
      state: job.state,
      progress: job.progress,
      done: job.done,
      ok: job.ok,
      message: job.message,
      out_dir: job.out_dir,
    });
    return NextResponse.json(job);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
