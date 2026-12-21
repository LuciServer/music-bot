import { NextRequest, NextResponse } from "next/server";
import { authorize } from "../../../../../lib/auth";
import { addTrackToPlaylist } from "../../../../../lib/apple-music";
import { canManagePlaylist } from "../../../../../lib/ownership";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, response } = await authorize(request);
  if (response) return response;
  try {
    const { id } = await params;
    if (!(await canManagePlaylist(user, id))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const body = (await request.json()) as { songId?: unknown };
    const songId = String(body.songId || "").trim();
    if (!songId) throw new Error("missing songId");
    await addTrackToPlaylist(id, songId);
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
