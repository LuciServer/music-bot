import { NextRequest, NextResponse } from "next/server";
import { authorize } from "../../../lib/auth";
import { getLibrary } from "../../../lib/apple-music";
import { getPlaylistAccessMap } from "../../../lib/ownership";

const noStore = { headers: { "Cache-Control": "no-store" } };

export async function GET(request: NextRequest) {
  const { user, response } = await authorize(request);
  if (response) return response;
  try {
    const refresh = request.nextUrl.searchParams.get("refresh") === "1";
    const data = await getLibrary({ refresh });
    if (user.role === "admin") {
      return NextResponse.json(data, noStore);
    }
    const access = await getPlaylistAccessMap(data.playlists.map((p) => p.id));
    const playlists = data.playlists.filter((p) => {
      const entry = access.get(p.id);
      return Boolean(
        entry &&
          (entry.ownerId === user.id || entry.sharedWith.includes(user.id)),
      );
    });
    return NextResponse.json({ playlists, songs: [], albums: [] }, noStore);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 502, ...noStore });
  }
}
