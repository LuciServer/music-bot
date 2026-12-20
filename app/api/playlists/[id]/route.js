import { NextResponse } from "next/server";
import { authorize } from "../../../../lib/auth";
import {
  deletePlaylist,
  getLibraryPlaylist,
  searchCatalog,
} from "../../../../lib/apple-music";
import {
  canAccessPlaylist,
  removePlaylistOwner,
} from "../../../../lib/ownership";

const noStore = { headers: { "Cache-Control": "no-store" } };

export async function GET(request, { params }) {
  const { user, response } = await authorize(request);
  if (response) return response;
  try {
    const { id } = await params;
    if (!(await canAccessPlaylist(user, id))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403, ...noStore });
    }
    const query = new URL(request.url).searchParams;
    const add = String(query.get("add") || "").trim();
    const refresh = query.get("refresh") === "1";
    const playlist = await getLibraryPlaylist(id, { refresh });
    const addResults = add ? (await searchCatalog(add)).songs : [];
    return NextResponse.json({ playlist, addResults }, noStore);
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 502, ...noStore });
  }
}

export async function DELETE(_request, { params }) {
  const { user, response } = await authorize(_request);
  if (response) return response;
  try {
    const { id } = await params;
    if (!(await canAccessPlaylist(user, id))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403, ...noStore });
    }
    await deletePlaylist(id);
    await removePlaylistOwner(id);
    return NextResponse.json({ ok: true }, noStore);
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400, ...noStore });
  }
}
