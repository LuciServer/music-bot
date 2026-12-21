import { NextRequest, NextResponse } from "next/server";
import { authorize } from "../../../lib/auth";
import { startDownload } from "../../../lib/downloader";
import { createDownload } from "../../../lib/downloads";

export async function POST(request: NextRequest) {
  const { user, response } = await authorize(request);
  if (response) return response;
  try {
    const body = (await request.json()) as {
      url?: unknown;
      title?: unknown;
      artist?: unknown;
      kind?: unknown;
    };
    if (typeof body.url !== "string") throw new Error("missing url");
    const id = await startDownload(body.url);
    await createDownload({
      jobId: id,
      ownerId: user.id,
      url: body.url,
      title: body.title ? String(body.title) : undefined,
      artist: body.artist ? String(body.artist) : undefined,
      kind: body.kind ? String(body.kind) : undefined,
    });
    return NextResponse.json({ id }, { status: 202 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
