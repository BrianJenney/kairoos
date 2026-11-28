import { prisma } from "@/lib/prisma";
import { dateFromIso, ljubljanaYesterday } from "@/lib/ljubljanaTime";
import {
  aggregateDaily,
  applyReconciledSnapshot,
  sumPerformance,
  toLeaderboard,
  type DailyPerformanceRow,
  type LeaderboardEntry,
  type PerformanceLine,
} from "@/lib/metrics";
import { currentAllowlist, offerAllowed, type OfferAllowlist } from "@/lib/offers";
import { canLogOutcome } from "@/lib/outcomes";
import { bookingToSource, eodToSource, snapshotToDaily } from "@/lib/performanceSource";

const eodInclude = {
  caller: { select: { name: true, email: true, rosterEmail: true } },
  offer: { select: { name: true } },
  client: { select: { name: true } },
} as const;

export interface FloorMetrics {
  allowlist: OfferAllowlist;
  yesterday: string;
  reconciledYesterday: boolean;
  daily: DailyPerformanceRow[];
  performance: PerformanceLine[];
  leaderboard: LeaderboardEntry[];
}

export async function getFloorMetrics(now = new Date()): Promise<FloorMetrics> {
  const allowlist = currentAllowlist();
  const yesterday = ljubljanaYesterday(now);
  const yesterdayDate = dateFromIso(yesterday);
  const [eods, bookings, marker, snapshot] = await Promise.all([
    prisma.eodSubmission.findMany({ include: eodInclude }),
    prisma.booking.findMany({ include: { setter: { select: { name: true } } } }),
    prisma.reconciliationDay.findUnique({ where: { reportDate: yesterdayDate } }),
    prisma.dailyPerformance.findMany({ where: { reportDate: yesterdayDate } }),
  ]);
  const live = aggregateDaily(
    eods.flatMap((row) => {
      const source = eodToSource(row);
      return source ? [source] : [];
    }),
    bookings.map(bookingToSource),
  );
  const merged = applyReconciledSnapshot(live, snapshot.map(snapshotToDaily), yesterday, Boolean(marker));
  const daily = merged.filter((row) => offerAllowed(row.offerKey, allowlist));
  const performance = sumPerformance(daily);
  return {
    allowlist,
    yesterday,
    reconciledYesterday: Boolean(marker),
    daily,
    performance,
    leaderboard: toLeaderboard(performance),
  };
}

export async function getLeaderboard() {
  const floor = await getFloorMetrics();
  return floor.leaderboard;
}

export async function listLoggableBookings(user: { role: string; email: string }) {
  const allowlist = currentAllowlist();
  const offerFilter = allowlist === "*" ? {} : { offerKey: { in: [...allowlist] } };
  const where =
    user.role === "ADMIN" || user.role === "CLOSER"
      ? offerFilter
      : { ...offerFilter, closerEmail: { equals: user.email, mode: "insensitive" as const } };
  const rows = await prisma.booking.findMany({
    where,
    orderBy: { submittedAt: "desc" },
    take: 50,
    include: { setter: { select: { name: true } } },
  });
  return rows.filter((row) => canLogOutcome(user, row));
}
