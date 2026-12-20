import { NextResponse } from "next/server";
import { authorize } from "../../../lib/auth";
import { searchCatalog } from "../../../lib/apple-music";

const noStore = { headers: { "Cache-Control": "no-store" } };

export async function GET(request) {
  const { response } = await authorize(request);
  if (response) return response;
  try {
    const params = new URL(request.url).searchParams;
    const q = String(params.get("q") || "").trim();
    if (!q) throw new Error("missing q");
    const refresh = params.get("refresh") === "1";
    return NextResponse.json(
      { results: await searchCatalog(q, { refresh }) },
      noStore,
    );
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400, ...noStore });
  }
}
