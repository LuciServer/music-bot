import { Readable } from 'node:stream';
import { NextRequest, NextResponse } from 'next/server';
import { authorize } from '@/lib/auth';
import { getLibraryPlaylist } from '@/lib/apple-music';
import { canAccessPlaylist } from '@/lib/ownership';
import { buildPlaylistZip } from '@/lib/playlist-zip';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, response } = await authorize(request);
  if (response) return response;
  try {
    const { id } = await params;
    if (!(await canAccessPlaylist(user, id))) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const playlist = await getLibraryPlaylist(id);
    const build = buildPlaylistZip(playlist);
    if (build.found === 0 || !build.stream) {
      return NextResponse.json(
        { error: 'No playlist tracks found on server (download them first)' },
        { status: 404 }
      );
    }
    const asciiName = build.filename
      .replace(/[^\x20-\x7e]/g, '_')
      .replace(/"/g, "'");
    const stream = Readable.toWeb(build.stream) as unknown as ReadableStream;
    return new NextResponse(stream, {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(build.filename)}`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
