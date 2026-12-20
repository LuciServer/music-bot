import { NextRequest, NextResponse } from "next/server";
import { authorize } from "../../../lib/auth";
import { createPlaylist } from "../../../lib/apple-music";
import { assignPlaylistOwner } from "../../../lib/ownership";

export async function POST(request: NextRequest) {
  const { user, response } = await authorize(request);
  if (response) return response;
  try {
    const body = (await request.json()) as {
      name?: unknown;
      description?: unknown;
    };
    const name = String(body.name || "").trim();
    const description = String(body.description || "").trim();
    if (!name) throw new Error("missing playlist name");
    const data = await createPlaylist(name, description);
    const id: string | null = data?.data?.[0]?.id || null;
    if (id) await assignPlaylistOwner(id, user.id, "created");
    return NextResponse.json({ id }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
