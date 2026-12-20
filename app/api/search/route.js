import { NextResponse } from "next/server";
import { searchCatalog } from "../../../lib/apple-music";

export async function GET(request) {
  try {
    const params = new URL(request.url).searchParams;
    const q = String(params.get("q") || "").trim();
    if (!q) throw new Error("missing q");
    const refresh = params.get("refresh") === "1";
    return NextResponse.json({ results: await searchCatalog(q, { refresh }) });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
