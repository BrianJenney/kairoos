import { prisma } from "@/lib/prisma";
import { dateFromIso, ljubljanaYesterday } from "@/lib/ljubljanaTime";
import {
  aggregateDaily,
  applyReconciledSnapshot,
  partitionDaily,
  summarizeUnmatched,
  sumPerformance,
  toLeaderboard,
  type DailyPerformanceRow,
  type LeaderboardEntry,
  type PerformanceLine,
  type UnmatchedLine,
} from "@/lib/metrics";
import { currentAllowlist, type OfferAllowlist } from "@/lib/offers";
import { canLogOutcome } from "@/lib/outcomes";
import { bookingToSource, eodToSource, snapshotToDaily } from "@/lib/performanceSource";

const eodSelect = {
  callerId: true,
  callerKey: true,
  submitterEmail: true,
  submitterName: true,
  offerKey: true,
  reportDate: true,
  dials: true,
  pickups: true,
  sets: true,
  reportedBookings: true,
  countsExcluded: true,
  caller: { select: { name: true, email: true, rosterEmail: true } },
  offer: { select: { name: true } },
  client: { select: { name: true } },
} as const;

const bookingSelect = {
  setterId: true,
  setterEmail: true,
  setterName: true,
  callerKey: true,
  offerKey: true,
  reportDate: true,
  outcome: true,
  prospectEmail: true,
  setter: { select: { name: true } },
} as const;

export interface FloorMetrics {
  allowlist: OfferAllowlist;
  yesterday: string;
  reconciledYesterday: boolean;
  daily: DailyPerformanceRow[];
  performance: PerformanceLine[];
  leaderboard: LeaderboardEntry[];
  unmatched: UnmatchedLine[];
}

export async function getFloorMetrics(now = new Date()): Promise<FloorMetrics> {
  const allowlist = currentAllowlist();
  const yesterday = ljubljanaYesterday(now);
  const yesterdayDate = dateFromIso(yesterday);
  const [eods, bookings, marker, snapshot] = await Promise.all([
    prisma.eodSubmission.findMany({ select: eodSelect }),
    prisma.booking.findMany({ select: bookingSelect }),
    prisma.reconciliationDay.findUnique({ where: { reportDate: yesterdayDate } }),
    prisma.dailyPerformance.findMany({ where: { reportDate: yesterdayDate } }),
  ]);
  const live = aggregateDaily(eods.map(eodToSource), bookings.map(bookingToSource));
  const merged = applyReconciledSnapshot(live, snapshot.map(snapshotToDaily), yesterday, Boolean(marker));
  const parts = partitionDaily(merged, allowlist);
  const performance = sumPerformance(parts.credited);
  return {
    allowlist,
    yesterday,
    reconciledYesterday: Boolean(marker),
    daily: parts.credited,
    performance,
    leaderboard: toLeaderboard(performance),
    unmatched: summarizeUnmatched(parts.unmatched),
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
