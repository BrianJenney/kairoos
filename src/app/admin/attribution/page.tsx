import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { Card } from "@/components/ui/Card";
import { getCallerForCurrentUser } from "@/lib/getCallerForCurrentUser";
import { prisma } from "@/lib/prisma";

const TH = "border-b border-slate-200 bg-slate-50 px-3 py-2";

export default async function AttributionPage() {
  await auth.protect();
  const admin = await getCallerForCurrentUser();
  if (!admin || admin.role !== "ADMIN") {
    return (
      <div className="mx-auto max-w-lg px-6 py-16 text-center">
        <h1 className="text-xl font-semibold text-slate-800">
          Admin access required
        </h1>
      </div>
    );
  }

  const [byClient, byOffer, byCaller, clients, offers, callers] = await Promise.all([
    prisma.eodSubmission.groupBy({
      by: ["clientId"],
      _sum: { dials: true, pickups: true, sets: true, leads: true },
    }),
    prisma.eodSubmission.groupBy({
      by: ["offerId"],
      _sum: { dials: true, pickups: true, sets: true, leads: true },
    }),
    prisma.eodSubmission.groupBy({
      by: ["callerId"],
      _sum: { dials: true, pickups: true, sets: true, leads: true },
    }),
    prisma.client.findMany(),
    prisma.offer.findMany({ include: { client: true } }),
    prisma.caller.findMany(),
  ]);

  const clientNameById = new Map(clients.map((c) => [c.id, c.name]));
  const offerById = new Map(offers.map((o) => [o.id, o]));
  const callerNameById = new Map(callers.map((c) => [c.id, c.name]));

  const clientRows = byClient
    .map((row) => ({
      name: row.clientId ? (clientNameById.get(row.clientId) ?? "Unknown client") : "No client",
      dials: row._sum.dials ?? 0,
      pickups: row._sum.pickups ?? 0,
      sets: row._sum.sets ?? 0,
      leads: row._sum.leads ?? 0,
    }))
    .sort((a, b) => b.dials - a.dials);

  const offerRows = byOffer
    .map((row) => {
      const offer = row.offerId ? offerById.get(row.offerId) : undefined;
      return {
        name: offer ? `${offer.client.name} — ${offer.name}` : "No offer",
        dials: row._sum.dials ?? 0,
        pickups: row._sum.pickups ?? 0,
        sets: row._sum.sets ?? 0,
        leads: row._sum.leads ?? 0,
      };
    })
    .sort((a, b) => b.dials - a.dials);

  const callerRows = byCaller
    .map((row) => ({
      name: callerNameById.get(row.callerId) ?? "Unknown caller",
      dials: row._sum.dials ?? 0,
      pickups: row._sum.pickups ?? 0,
      sets: row._sum.sets ?? 0,
      leads: row._sum.leads ?? 0,
    }))
    .sort((a, b) => b.dials - a.dials);

  const tableHead = (
    <thead className="text-xs uppercase tracking-wide text-slate-500">
      <tr>
        <th className={TH}>Name</th>
        <th className={`${TH} text-right`}>Dials</th>
        <th className={`${TH} text-right`}>Pickups</th>
        <th className={`${TH} text-right`}>Sets</th>
        <th className={`${TH} text-right`}>Leads</th>
      </tr>
    </thead>
  );

  const renderRows = (rows: typeof clientRows) =>
    rows.map((row) => (
      <tr key={row.name} className="even:bg-slate-50/60 hover:bg-blue-50/60">
        <td className="px-3 py-1.5 font-medium whitespace-nowrap text-slate-800">{row.name}</td>
        <td className="px-3 py-1.5 text-right tabular-nums">{row.dials}</td>
        <td className="px-3 py-1.5 text-right tabular-nums">{row.pickups}</td>
        <td className="px-3 py-1.5 text-right tabular-nums">{row.sets}</td>
        <td className="px-3 py-1.5 text-right tabular-nums">{row.leads}</td>
      </tr>
    ));

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-6 py-10">
      <div>
        <Link href="/admin" className="text-sm text-slate-500 hover:text-slate-700">
          ← Back to admin
        </Link>
        <h1 className="mt-2 text-2xl font-semibold text-slate-800">Attribution</h1>
        <p className="text-slate-500">
          All-time totals grouped by client, offer, and caller.
        </p>
      </div>

      <Card>
        <h2 className="mb-4 text-lg font-semibold text-slate-800">By client</h2>
        {clientRows.length === 0 ? (
          <p className="text-sm text-slate-500">No submissions yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
              {tableHead}
              <tbody className="divide-y divide-slate-100">{renderRows(clientRows)}</tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <h2 className="mb-4 text-lg font-semibold text-slate-800">By offer</h2>
        {offerRows.length === 0 ? (
          <p className="text-sm text-slate-500">No submissions yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
              {tableHead}
              <tbody className="divide-y divide-slate-100">{renderRows(offerRows)}</tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <h2 className="mb-4 text-lg font-semibold text-slate-800">By caller</h2>
        {callerRows.length === 0 ? (
          <p className="text-sm text-slate-500">No submissions yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
              {tableHead}
              <tbody className="divide-y divide-slate-100">{renderRows(callerRows)}</tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
