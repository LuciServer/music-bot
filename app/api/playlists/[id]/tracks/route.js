import { NextResponse } from "next/server";
import { addTrackToPlaylist } from "../../../../../lib/apple-music";

export async function POST(request, { params }) {
  try {
    const { id } = await params;
    const body = await request.json();
    const songId = String(body.songId || "").trim();
    if (!songId) throw new Error("missing songId");
    await addTrackToPlaylist(id, songId);
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
