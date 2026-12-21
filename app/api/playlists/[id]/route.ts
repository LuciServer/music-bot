import { NextRequest, NextResponse } from 'next/server';
import { authorize } from '@/lib/auth';
import {
  deletePlaylist,
  getLibraryPlaylist,
  searchCatalog,
} from '@/lib/apple-music';
import {
  canAccessPlaylist,
  canManagePlaylist,
  getPlaylistAccess,
  removePlaylistOwner,
  resolveUsernames,
} from '@/lib/ownership';

const noStore = { headers: { 'Cache-Control': 'no-store' } };

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, response } = await authorize(request);
  if (response) return response;
  try {
    const { id } = await params;
    if (!(await canAccessPlaylist(user, id))) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403, ...noStore }
      );
    }
    const query = request.nextUrl.searchParams;
    const add = String(query.get('add') || '').trim();
    const refresh = query.get('refresh') === '1';
    const canManage = await canManagePlaylist(user, id);
    const playlist = await getLibraryPlaylist(id, { refresh });
    if (user.role === 'admin') {
      const access = await getPlaylistAccess(id);
      if (access) {
        const names = await resolveUsernames([
          access.ownerId,
          ...access.sharedWith,
        ]);
        playlist.owner = names.get(access.ownerId) ?? null;
        playlist.sharedWith = access.sharedWith.map(
          uid => names.get(uid) ?? uid
        );
      } else {
        playlist.owner = null;
        playlist.sharedWith = [];
      }
    }
    const addResults = add && canManage ? (await searchCatalog(add)).songs : [];
    return NextResponse.json({ playlist, addResults, canManage }, noStore);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 502, ...noStore });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, response } = await authorize(request);
  if (response) return response;
  try {
    const { id } = await params;
    if (!(await canManagePlaylist(user, id))) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403, ...noStore }
      );
    }
    await deletePlaylist(id);
    await removePlaylistOwner(id);
    return NextResponse.json({ ok: true }, noStore);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 400, ...noStore });
  }
}
