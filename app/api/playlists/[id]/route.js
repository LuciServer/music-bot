import { NextResponse } from "next/server";
import {
  deletePlaylist,
  getLibraryPlaylist,
  searchCatalog,
} from "../../../../lib/apple-music";

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const query = new URL(request.url).searchParams;
    const add = String(query.get("add") || "").trim();
    const refresh = query.get("refresh") === "1";
    const playlist = await getLibraryPlaylist(id, { refresh });
    const addResults = add ? (await searchCatalog(add)).songs : [];
    return NextResponse.json({ playlist, addResults });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 502 });
  }
}

export async function DELETE(_request, { params }) {
  try {
    const { id } = await params;
    await deletePlaylist(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
