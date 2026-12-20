import { NextResponse } from "next/server";
import { authorize } from "../../../lib/auth";
import { createPlaylist } from "../../../lib/apple-music";
import { assignPlaylistOwner } from "../../../lib/ownership";

export async function POST(request) {
  const { user, response } = await authorize(request);
  if (response) return response;
  try {
    const body = await request.json();
    const name = String(body.name || "").trim();
    const description = String(body.description || "").trim();
    if (!name) throw new Error("missing playlist name");
    const data = await createPlaylist(name, description);
    const id = data?.data?.[0]?.id || null;
    if (id) await assignPlaylistOwner(id, user.id, "created");
    return NextResponse.json({ id }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
