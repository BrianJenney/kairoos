import { NextRequest, NextResponse } from "next/server";
import { getCallerForCurrentUser } from "@/lib/getCallerForCurrentUser";
import { readMetricsForViewer } from "@/lib/readMetrics";
import { asMetricsViewer, type MetricsSurface } from "@/lib/viewScope";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const caller = await getCallerForCurrentUser();
  const params = request.nextUrl.searchParams;
  const surface: MetricsSurface = params.get("surface") === "client" ? "client" : "leaderboard";
  const result = await readMetricsForViewer(
    caller ? asMetricsViewer(caller.role, caller.clientId) : null,
    {
      surface,
      clientId: params.get("clientId"),
      offerKey: params.get("offer"),
    },
  );
  return NextResponse.json(result.body, { status: result.status });
}
