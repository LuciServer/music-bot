import { NextResponse } from "next/server";
import { getLibrary } from "../../../lib/apple-music";

export async function GET(request) {
  try {
    const refresh = new URL(request.url).searchParams.get("refresh") === "1";
    return NextResponse.json(await getLibrary({ refresh }));
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 502 });
  }
}
