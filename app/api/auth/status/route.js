import { NextResponse } from "next/server";
import { userCount } from "../../../../lib/auth";

export async function GET() {
  try {
    return NextResponse.json({ needsSetup: (await userCount()) === 0 });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
