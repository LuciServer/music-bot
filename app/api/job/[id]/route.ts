import { NextRequest, NextResponse } from "next/server";
import { authorize } from "../../../../lib/auth";
import { getJob } from "../../../../lib/downloader";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { response } = await authorize(request);
  if (response) return response;
  const { id } = await params;
  try {
    return NextResponse.json(await getJob(id));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
