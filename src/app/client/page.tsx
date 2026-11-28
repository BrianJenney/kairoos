import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Select } from "@/components/ui/FormControls";
import { getCallerForCurrentUser } from "@/lib/getCallerForCurrentUser";
import { getFloorMetrics } from "@/lib/floorMetrics";
import { canonicalizeOfferName, offerAllowed } from "@/lib/offers";
import { prisma } from "@/lib/prisma";

const PAGE_SIZE = 25;

export default async function ClientDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; clientId?: string }>;
}) {
  await auth.protect();
  const caller = await getCallerForCurrentUser();
  const isAdmin = caller?.role === "ADMIN";
  const isClientUser = caller?.role === "CLIENT" && Boolean(caller.clientId);

  if (!caller || (!isAdmin && !isClientUser)) {
    return (
      <div className="mx-auto max-w-lg px-6 py-16 text-center">
        <h1 className="text-xl font-semibold text-slate-800">
          Client access required
        </h1>
        <p className="mt-2 text-slate-600">
          Ask your Kairoos contact to set up your account.
        </p>
      </div>
    );
  }

  const { page: pageParam, clientId: clientIdParam } = await searchParams;
  const allClients = isAdmin
    ? await prisma.client.findMany({ orderBy: { name: "asc" } })
    : [];
  const clientId = isAdmin ? clientIdParam || allClients[0]?.id : caller.clientId!;

  if (isAdmin && !clientId) {
    return (
      <div className="mx-auto max-w-lg px-6 py-16 text-center">
        <h1 className="text-xl font-semibold text-slate-800">No clients yet</h1>
        <p className="mt-2 text-slate-600">
          Add a client in{" "}
          <Link href="/admin" className="text-blue-600 hover:underline">
            Admin
          </Link>{" "}
          to preview their dashboard.
        </p>
      </div>
    );
  }

  const page = Math.max(1, Number(pageParam) || 1);
  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);

  const [client, offers, submissions, totalCount, totals, week, byOffer, teamLinks, byCaller] = await Promise.all([
    prisma.client.findUnique({ where: { id: clientId } }),
    prisma.offer.findMany({ where: { clientId }, orderBy: { name: "asc" } }),
    prisma.eodSubmission.findMany({
      where: { clientId },
      include: { caller: true, offer: true },
      orderBy: [{ reportDate: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    prisma.eodSubmission.count({ where: { clientId } }),
    prisma.eodSubmission.aggregate({
      where: { clientId },
      _sum: { dials: true, pickups: true, sets: true, leads: true },
    }),
    prisma.eodSubmission.aggregate({
      where: { clientId, reportDate: { gte: weekAgo } },
      _sum: { dials: true, sets: true, leads: true },
    }),
    prisma.eodSubmission.groupBy({
      by: ["offerId"],
      where: { clientId },
      _sum: { dials: true, pickups: true, sets: true, leads: true },
    }),
    prisma.callerOffer.findMany({
      where: { offer: { clientId } },
      include: { caller: true, offer: true },
    }),
    prisma.eodSubmission.groupBy({
      by: ["callerId"],
      where: { clientId },
      _sum: { dials: true, sets: true, leads: true },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const dials = totals._sum.dials ?? 0;
  const pickups = totals._sum.pickups ?? 0;
  const sets = totals._sum.sets ?? 0;
  const leads = totals._sum.leads ?? 0;
  const pct = (part: number, whole: number) => (whole ? `${((part / whole) * 100).toFixed(1)}%` : "—");
  const clientKeys = [
    ...new Set(
      [client?.name, ...offers.map((offer) => offer.name)]
        .map((name) => canonicalizeOfferName(name)?.key)
        .filter((key): key is string => Boolean(key)),
    ),
  ];
  const singleSource = clientKeys.length > 0 && clientKeys.every((key) => offerAllowed(key));
  const floor = singleSource ? await getFloorMetrics() : null;
  const sourced = floor?.performance.filter((row) => clientKeys.includes(row.offerKey)) ?? [];
  const sourcedTotals = sourced.reduce(
    (sum, row) => ({
      dials: sum.dials + row.dials,
      contacts: sum.contacts + row.contacts,
      bookings: sum.bookings + row.bookings,
      shows: sum.shows + row.shows,
      closes: sum.closes + row.closes,
    }),
    { dials: 0, contacts: 0, bookings: 0, shows: 0, closes: 0 },
  );
  const offerName = new Map(offers.map((o) => [o.id, o.name]));
  const totalsByCaller = new Map(byCaller.map((row) => [row.callerId, row._sum]));
  const team = [...new Set(teamLinks.map((l) => l.caller.id))].map((id) => {
    const mine = teamLinks.filter((l) => l.caller.id === id);
    return { id, name: mine[0].caller.name, offers: mine.map((l) => l.offer.name), sums: totalsByCaller.get(id) };
  });
  const pageLink = (target: number) =>
    `/client?page=${target}${isAdmin ? `&clientId=${clientId}` : ""}`;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-600">Client dashboard</p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {client?.name ?? "Your"} results
          </h1>
          <p className="text-sm text-slate-500">Everything our callers are doing across your offers.</p>
        </div>
        {isAdmin && allClients.length > 0 ? (
          <form method="GET" className="flex items-end gap-2">
            <Select name="clientId" defaultValue={clientId} className="w-48" aria-label="Client">
              {allClients.map((clientRow) => (
                <option key={clientRow.id} value={clientRow.id}>
                  {clientRow.name}
                </option>
              ))}
            </Select>
            <Button type="submit" variant="secondary" size="sm">
              View
            </Button>
          </form>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {floor ? (
          <>
            <Tile label="Dials" value={sourcedTotals.dials} sub="From end-of-day reports" />
            <Tile label="Contacts" value={sourcedTotals.contacts} sub={`${pct(sourcedTotals.contacts, sourcedTotals.dials)} of dials`} />
            <Tile label="Bookings" value={sourcedTotals.bookings} sub={`${sourcedTotals.shows} shows, from handoff forms`} />
            <Tile label="Closes" value={sourcedTotals.closes} sub={`${pct(sourcedTotals.closes, sourcedTotals.shows)} of shows`} />
          </>
        ) : (
          <>
            <Tile label="Dials" value={dials} sub={`${week._sum.dials ?? 0} in the last 7 days`} />
            <Tile label="Pickups" value={pickups} sub={`${pct(pickups, dials)} of dials`} />
            <Tile label="Sets" value={sets} sub={`${week._sum.sets ?? 0} in the last 7 days`} />
            <Tile label="Leads" value={leads} sub={`${pct(leads, pickups)} of pickups`} />
          </>
        )}
      </div>

      {byOffer.filter((row) => row.offerId).length > 0 ? (
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">By offer</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {byOffer
              .filter((row) => row.offerId)
              .map((row) => (
                <Card key={row.offerId} className="p-4">
                  <p className="font-medium text-slate-900">{offerName.get(row.offerId!) ?? "Offer"}</p>
                  <dl className="mt-2 grid grid-cols-4 gap-2 text-center">
                    {floor
                      ? (["dials", "contacts", "bookings", "closes"] as const).map((key) => {
                          const offerKey = canonicalizeOfferName(offerName.get(row.offerId!) ?? "")?.key;
                          const value = sourced
                            .filter((item) => item.offerKey === offerKey)
                            .reduce((sum, item) => sum + item[key], 0);
                          return (
                            <div key={key}>
                              <dd className="text-lg font-semibold tabular-nums text-slate-900">{value}</dd>
                              <dt className="text-xs capitalize text-slate-400">{key}</dt>
                            </div>
                          );
                        })
                      : (["dials", "pickups", "sets", "leads"] as const).map((key) => (
                          <div key={key}>
                            <dd className="text-lg font-semibold tabular-nums text-slate-900">{row._sum[key] ?? 0}</dd>
                            <dt className="text-xs capitalize text-slate-400">{key}</dt>
                          </div>
                        ))}
                  </dl>
                </Card>
              ))}
          </div>
        </section>
      ) : null}

      {team.length > 0 ? (
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">Your team</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {team.map((member) => (
              <Card key={member.id} className="p-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                    {member.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900">{member.name}</p>
                    <p className="truncate text-xs text-slate-400">{member.offers.join(", ")}</p>
                  </div>
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                  {floor
                    ? (["dials", "bookings", "closes"] as const).map((key) => (
                        <div key={key}>
                          <dd className="text-lg font-semibold tabular-nums text-slate-900">
                            {sourced
                              .filter((item) => item.callerId === member.id)
                              .reduce((sum, item) => sum + item[key], 0)}
                          </dd>
                          <dt className="text-xs capitalize text-slate-400">{key}</dt>
                        </div>
                      ))
                    : (["dials", "sets", "leads"] as const).map((key) => (
                        <div key={key}>
                          <dd className="text-lg font-semibold tabular-nums text-slate-900">{member.sums?.[key] ?? 0}</dd>
                          <dt className="text-xs capitalize text-slate-400">{key}</dt>
                        </div>
                      ))}
                </dl>
              </Card>
            ))}
          </div>
        </section>
      ) : null}

      <Card className="p-0">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="text-lg font-semibold text-slate-900">Daily reports</h2>
          <span className="text-sm text-slate-400">{totalCount} total</span>
        </div>
        {submissions.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-slate-500">
            No reports yet. They&apos;ll show up here as soon as callers log them.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Caller</th>
                  <th className="px-3 py-2.5">Offer</th>
                  <th className="px-3 py-2.5 text-right">Dials</th>
                  <th className="px-3 py-2.5 text-right">Pickups</th>
                  <th className="px-3 py-2.5 text-right">{floor ? "EOD booked" : "Sets"}</th>
                  <th className="px-3 py-2.5 text-right">Leads</th>
                  <th className="px-3 py-2.5">Notes</th>
                  <th className="px-5 py-2.5">Recordings</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {submissions.map((submission) => (
                  <tr key={submission.id} className="align-top hover:bg-blue-50/40">
                    <td className="whitespace-nowrap px-5 py-3">
                      {submission.reportDate.toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 font-medium text-slate-900">
                      {submission.caller?.name ?? submission.submitterName ?? "Unmatched"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">{submission.offer?.name ?? "—"}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{submission.dials}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{submission.pickups}</td>
                    <td className="px-3 py-3 text-right font-medium tabular-nums text-slate-900">
                      {submission.reportedBookings || submission.sets}
                    </td>
                    <td className="px-3 py-3 text-right font-medium tabular-nums text-slate-900">{submission.leads}</td>
                    <td className="max-w-xs px-3 py-3 text-slate-500">{submission.notes ?? "—"}</td>
                    <td className="px-5 py-3">
                      {submission.recordingLinks.length > 0 ? (
                        <div className="flex flex-col gap-0.5">
                          {submission.recordingLinks.map((link, index) => (
                            <a
                              key={link}
                              href={link}
                              className="text-blue-600 hover:underline"
                              target="_blank"
                              rel="noreferrer"
                            >
                              Recording {index + 1}
                            </a>
                          ))}
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {totalPages > 1 ? (
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-sm text-slate-600">
            <span>
              Page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              {page > 1 ? (
                <Link href={pageLink(page - 1)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs hover:bg-slate-50">
                  ← Previous
                </Link>
              ) : null}
              {page < totalPages ? (
                <Link href={pageLink(page + 1)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs hover:bg-slate-50">
                  Next →
                </Link>
              ) : null}
            </div>
          </div>
        ) : null}
      </Card>
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: number; sub: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums text-slate-900">{value.toLocaleString()}</p>
      <p className="mt-1 text-xs text-slate-400">{sub}</p>
    </Card>
  );
}
