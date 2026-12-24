import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { NextRequest, NextResponse } from 'next/server';
import { authorize } from '@/lib/auth';
import { findTrackFile } from '@/lib/music-files';

const CONTENT_TYPES: Record<string, string> = {
  '.m4a': 'audio/mp4',
  '.alac': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
  '.wav': 'audio/wav',
};

export async function GET(request: NextRequest) {
  const { response } = await authorize(request);
  if (response) return response;
  const params = request.nextUrl.searchParams;
  const title = String(params.get('title') || '').trim();
  const artist = String(params.get('artist') || '').trim();
  if (!title) {
    return NextResponse.json({ error: 'missing title' }, { status: 400 });
  }
  const refresh = params.get('refresh') === '1';
  const file = findTrackFile(title, artist, { refresh });
  if (!file) {
    return NextResponse.json(
      { error: 'File not found on server (download it first)' },
      { status: 404 }
    );
  }
  let stat: fs.Stats;
  try {
    stat = fs.statSync(file.absolutePath);
  } catch {
    return NextResponse.json(
      { error: 'File not found on server (download it first)' },
      { status: 404 }
    );
  }
  const ext = path.extname(file.filename).toLowerCase();
  const asciiName = file.filename
    .replace(/[^\x20-\x7e]/g, '_')
    .replace(/"/g, "'");
  const stream = Readable.toWeb(
    fs.createReadStream(file.absolutePath)
  ) as unknown as ReadableStream;
  return new NextResponse(stream, {
    headers: {
      'Content-Type': CONTENT_TYPES[ext] || 'application/octet-stream',
      'Content-Length': String(stat.size),
      'Content-Disposition': `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
      'Cache-Control': 'no-store',
    },
  });
}
