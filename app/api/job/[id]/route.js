import { NextResponse } from "next/server";
import { authorize } from "../../../../lib/auth";
import { getJob } from "../../../../lib/downloader";

export async function GET(request, { params }) {
  const { response } = await authorize(request);
  if (response) return response;
  const { id } = await params;
  try {
    return NextResponse.json(await getJob(id));
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 502 });
  }
}
