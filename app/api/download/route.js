import { NextResponse } from "next/server";
import { startDownload } from "../../../lib/downloader";

export async function POST(request) {
  try {
    const { url } = await request.json();
    if (typeof url !== "string") throw new Error("missing url");
    const id = await startDownload(url);
    return NextResponse.json({ id }, { status: 202 });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
