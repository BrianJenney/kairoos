import { NextRequest, NextResponse } from "next/server";
import { refreshDirectory } from "@/lib/directoryStore";
import { ingestTallyPayload } from "@/lib/tallyIngest";
import { secretsMatch } from "@/lib/secrets";

export async function POST(request: NextRequest) {
  if (!secretsMatch(request.nextUrl.searchParams.get("secret"), process.env.TALLY_WEBHOOK_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await refreshDirectory();
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const result = await ingestTallyPayload(payload);
  if (result.httpStatus === 400) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  if (result.deduped) {
    return NextResponse.json({ deduped: true }, { status: 200 });
  }
  return NextResponse.json({ deduped: false, kind: result.kind }, { status: 201 });
}
