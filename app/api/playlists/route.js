import { NextResponse } from "next/server";
import { createPlaylist } from "../../../lib/apple-music";

export async function POST(request) {
  try {
    const body = await request.json();
    const name = String(body.name || "").trim();
    const description = String(body.description || "").trim();
    if (!name) throw new Error("missing playlist name");
    const data = await createPlaylist(name, description);
    return NextResponse.json(
      { id: data?.data?.[0]?.id || null },
      { status: 201 },
    );
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
