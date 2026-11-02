import { prisma } from "@/lib/prisma";

export async function getLeaderboard() {
  const totalsByCaller = await prisma.eodSubmission.groupBy({
    by: ["callerId"],
    _sum: { dials: true, sets: true },
  });

  const callerIds = totalsByCaller.map((row) => row.callerId);
  const callers = await prisma.caller.findMany({
    where: { id: { in: callerIds } },
  });
  const callerById = new Map(callers.map((caller) => [caller.id, caller]));

  return totalsByCaller
    .map((row) => ({
      callerId: row.callerId,
      name: callerById.get(row.callerId)?.name ?? "Unknown",
      dials: row._sum.dials ?? 0,
      sets: row._sum.sets ?? 0,
    }))
    .sort((first, second) => second.dials - first.dials);
}
