import { NextResponse } from "next/server";
import { authorize } from "../../../lib/auth";
import { getLibrary } from "../../../lib/apple-music";
import { getPlaylistOwners } from "../../../lib/ownership";

const noStore = { headers: { "Cache-Control": "no-store" } };

export async function GET(request) {
  const { user, response } = await authorize(request);
  if (response) return response;
  try {
    const refresh = new URL(request.url).searchParams.get("refresh") === "1";
    const data = await getLibrary({ refresh });
    if (user.role === "admin") {
      return NextResponse.json(data, noStore);
    }
    const owners = await getPlaylistOwners(data.playlists.map((p) => p.id));
    const playlists = data.playlists.filter(
      (p) => owners.get(p.id) === user.id,
    );
    return NextResponse.json({ playlists, songs: [], albums: [] }, noStore);
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 502, ...noStore });
  }
}
