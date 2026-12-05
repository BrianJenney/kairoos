import { NextRequest, NextResponse } from "next/server";
import { refreshDirectory } from "@/lib/directoryStore";
import { dateFromIso, ljubljanaYesterday, shouldRebuildYesterday } from "@/lib/ljubljanaTime";
import { prisma } from "@/lib/prisma";
import { rebuildPerformanceDay } from "@/lib/rebuildPerformance";
import { bearerToken, secretsMatch } from "@/lib/secrets";

export const dynamic = "force-dynamic";

// Vercel cron is UTC. This route is scheduled hourly and rebuilds yesterday only
// at 09:00 Europe/Ljubljana (CET in winter, CEST in summer), with later same-day
// retries if that run did not record a reconciliation.
export async function GET(request: NextRequest) {
  if (!secretsMatch(bearerToken(request.headers.get("authorization")), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await refreshDirectory();
  const now = new Date();
  const yesterday = ljubljanaYesterday(now);
  const marker = await prisma.reconciliationDay.findUnique({
    where: { reportDate: dateFromIso(yesterday) },
  });
  const force = request.nextUrl.searchParams.get("force") === "1";
  if (!shouldRebuildYesterday(now, Boolean(marker), force)) {
    return NextResponse.json({ ok: true, skipped: true, reportDate: yesterday });
  }

  const result = await rebuildPerformanceDay(dateFromIso(yesterday), { reconcile: true });
  return NextResponse.json({ ok: true, skipped: false, ...result });
}
