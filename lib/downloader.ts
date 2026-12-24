import type { DownloadJob } from '@/types/music';

const DOWNLOADER_URL = (
  process.env.DOWNLOADER_URL || 'http://127.0.0.1:27822'
).replace(/\/+$/, '');

export function isAppleUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return (
      url.protocol === 'https:' &&
      (host === 'music.apple.com' || host.endsWith('.music.apple.com'))
    );
  } catch {
    return false;
  }
}

async function call<T>(pathname: string, options?: RequestInit): Promise<T> {
  const headers = new Headers(options?.headers);
  const token = process.env.DOWNLOADER_TOKEN;
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(`${DOWNLOADER_URL}${pathname}`, {
    cache: 'no-store',
    ...options,
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Downloader returned ${res.status}`);
  }
  return data;
}

export async function startDownload(url: string, id?: string): Promise<string> {
  if (!isAppleUrl(url)) {
    throw new Error('Only https://music.apple.com links are allowed');
  }
  const data = await call<{ id: string }>('/api/download', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(id ? { url, id } : { url }),
  });
  return data.id;
}

export function getJob(id: string): Promise<DownloadJob> {
  return call<DownloadJob>(`/api/job/${encodeURIComponent(id)}`);
}

export async function notify(text: string): Promise<boolean> {
  try {
    await call('/api/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(5000),
    });
    return true;
  } catch {
    return false;
  }
}
