import { NextRequest, NextResponse } from "next/server";
import { authorize } from "../../../lib/auth";
import { startDownload } from "../../../lib/downloader";

export async function POST(request: NextRequest) {
  const { response } = await authorize(request);
  if (response) return response;
  try {
    const { url } = (await request.json()) as { url?: unknown };
    if (typeof url !== "string") throw new Error("missing url");
    const id = await startDownload(url);
    return NextResponse.json({ id }, { status: 202 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
