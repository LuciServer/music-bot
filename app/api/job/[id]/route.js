import { NextResponse } from "next/server";
import { getJob } from "../../../../lib/downloader";

export async function GET(_request, { params }) {
  const { id } = await params;
  try {
    return NextResponse.json(await getJob(id));
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 502 });
  }
}
