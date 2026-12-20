import { NextResponse } from "next/server";
import {
  deletePlaylist,
  getLibraryPlaylist,
  searchCatalog,
} from "../../../../lib/apple-music";

const noStore = { headers: { "Cache-Control": "no-store" } };

export async function GET(request, { params }) {
  try {
    const { id } = await params;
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
  try {
    const { id } = await params;
    await deletePlaylist(id);
    return NextResponse.json({ ok: true }, noStore);
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400, ...noStore });
  }
}
