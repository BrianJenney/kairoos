import { prisma } from "@/lib/prisma";
import { aggregateDaily } from "@/lib/metrics";
import { bookingToSource, dayBounds, eodToSource } from "@/lib/performanceSource";

const eodInclude = {
  caller: { select: { name: true, email: true, rosterEmail: true } },
  offer: { select: { name: true } },
  client: { select: { name: true } },
} as const;

const bookingInclude = {
  setter: { select: { name: true } },
} as const;

export async function rebuildPerformanceDay(reportDate: Date, options?: { reconcile?: boolean }) {
  const { start, end, iso } = dayBounds(reportDate);
  const [eods, bookings, existing] = await Promise.all([
    prisma.eodSubmission.findMany({
      where: { reportDate: { gte: start, lt: end } },
      include: eodInclude,
    }),
    prisma.booking.findMany({
      where: { reportDate: { gte: start, lt: end } },
      include: bookingInclude,
    }),
    prisma.reconciliationDay.findUnique({ where: { reportDate: start } }),
  ]);
  const rows = aggregateDaily(
    eods.flatMap((row) => {
      const source = eodToSource(row);
      return source ? [source] : [];
    }),
    bookings.map(bookingToSource),
  );
  const reconcile = options?.reconcile ?? Boolean(existing);
  await prisma.$transaction([
    prisma.dailyPerformance.deleteMany({ where: { reportDate: start } }),
    ...(rows.length
      ? [
          prisma.dailyPerformance.createMany({
            data: rows.map((row) => ({
              reportDate: start,
              callerKey: row.callerKey,
              callerId: row.callerId,
              callerName: row.callerName,
              offerKey: row.offerKey,
              dials: row.dials,
              contacts: row.contacts,
              bookings: row.bookings,
              shows: row.shows,
              closes: row.closes,
              reportedBookings: row.reportedBookings,
            })),
          }),
        ]
      : []),
    ...(reconcile
      ? [
          prisma.reconciliationDay.upsert({
            where: { reportDate: start },
            create: { reportDate: start, rowCount: rows.length },
            update: { rebuiltAt: new Date(), rowCount: rows.length },
          }),
        ]
      : []),
  ]);
  return { reportDate: iso, rows: rows.length, reconciled: reconcile };
}
