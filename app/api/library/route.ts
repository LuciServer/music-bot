import { NextRequest, NextResponse } from 'next/server';
import { authorize } from '@/lib/auth';
import { getLibrary } from '@/lib/apple-music';
import { getPlaylistAccessMap, resolveUsernames } from '@/lib/ownership';

const noStore = { headers: { 'Cache-Control': 'no-store' } };

export async function GET(request: NextRequest) {
  const { user, response } = await authorize(request);
  if (response) return response;
  try {
    const refresh = request.nextUrl.searchParams.get('refresh') === '1';
    const data = await getLibrary({ refresh });
    const access = await getPlaylistAccessMap(data.playlists.map(p => p.id));
    if (user.role === 'admin') {
      const names = await resolveUsernames(
        [...access.values()].flatMap(a => [a.ownerId, ...a.sharedWith])
      );
      return NextResponse.json(
        {
          ...data,
          playlists: data.playlists.map(p => {
            const a = access.get(p.id);
            return {
              ...p,
              owner: a ? (names.get(a.ownerId) ?? null) : null,
              sharedWith: a ? a.sharedWith.map(id => names.get(id) ?? id) : [],
            };
          }),
        },
        noStore
      );
    }
    const playlists = data.playlists.filter(p => {
      const entry = access.get(p.id);
      return Boolean(
        entry &&
        (entry.ownerId === user.id || entry.sharedWith.includes(user.id))
      );
    });
    return NextResponse.json({ playlists, songs: [], albums: [] }, noStore);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 502, ...noStore });
  }
}
