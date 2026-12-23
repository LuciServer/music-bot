import { NextRequest, NextResponse } from 'next/server';
import { authorize } from '@/lib/auth';
import { getJob } from '@/lib/downloader';
import { listDownloads, updateDownload } from '@/lib/downloads';

const noStore = { headers: { 'Cache-Control': 'no-store' } };
const REFRESH_LIMIT = 20;

export async function GET(request: NextRequest) {
  const { user, response } = await authorize(request);
  if (response) return response;
  try {
    const views = await listDownloads(user.id, user.role === 'admin');
    // Refresh the least-recently-updated active jobs first so large lists
    // rotate through the cap instead of starving the oldest rows.
    const stale = views
      .filter(view => !view.done)
      .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
      .slice(0, REFRESH_LIMIT);
    const refreshed = await Promise.all(
      stale.map(async view => {
        try {
          const job = await getJob(view.jobId);
          await updateDownload(view.jobId, {
            state: job.state,
            progress: job.progress,
            done: job.done,
            ok: job.ok,
            message: job.message,
            out_dir: job.out_dir,
          });
          return {
            ...view,
            state: job.state,
            progress: job.progress,
            done: job.done,
            ok: job.ok,
            message: job.message,
            outDir: job.out_dir,
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          if (message.includes('404')) {
            const failedMessage = 'Job no longer available (server restarted?)';
            await updateDownload(view.jobId, {
              state: 'Unknown',
              done: true,
              ok: false,
              message: failedMessage,
            });
            return {
              ...view,
              state: 'Unknown',
              done: true,
              ok: false,
              message: failedMessage,
            };
          }
          return view;
        }
      })
    );
    const refreshedMap = new Map(refreshed.map(view => [view.jobId, view]));
    return NextResponse.json(
      { downloads: views.map(view => refreshedMap.get(view.jobId) || view) },
      noStore
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500, ...noStore });
  }
}
