import { NextResponse } from "next/server";
import { authorize } from "../../../../../lib/auth";
import { addTrackToPlaylist } from "../../../../../lib/apple-music";
import { canAccessPlaylist } from "../../../../../lib/ownership";

export async function POST(request, { params }) {
  const { user, response } = await authorize(request);
  if (response) return response;
  try {
    const { id } = await params;
    if (!(await canAccessPlaylist(user, id))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const body = await request.json();
    const songId = String(body.songId || "").trim();
    if (!songId) throw new Error("missing songId");
    await addTrackToPlaylist(id, songId);
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
