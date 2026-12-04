import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { LeaderboardTable } from "@/components/LeaderboardTable";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Select } from "@/components/ui/FormControls";
import { getCallerForCurrentUser } from "@/lib/getCallerForCurrentUser";
import { getFloorMetrics } from "@/lib/floorMetrics";
import { totalActivity } from "@/lib/metrics";
import { offerDisplayName, resolveAllowlist } from "@/lib/offers";
import { prisma } from "@/lib/prisma";
import {
  asMetricsViewer,
  authorizeMetricsRead,
  handleMetricsRead,
  pageClientRequest,
  type ScopeClient,
} from "@/lib/viewScope";

const PAGE_SIZE = 25;

export default async function ClientDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; clientId?: string }>;
}) {
  await auth.protect();
  const caller = await getCallerForCurrentUser();
  const viewer = caller ? asMetricsViewer(caller.role, caller.clientId) : null;
  const isAdmin = viewer?.role === "ADMIN";
  const isClientUser = viewer?.role === "CLIENT" && Boolean(viewer.clientId);

  if (!viewer || (!isAdmin && !isClientUser)) {
    return (
      <div className="mx-auto max-w-lg px-6 py-16 text-center">
        <h1 className="text-xl font-semibold text-slate-800">Client access required</h1>
        <p className="mt-2 text-slate-600">Ask your Kairoos contact to set up your account.</p>
      </div>
    );
  }

  const { page: pageParam, clientId: clientIdParam } = await searchParams;
  const floorPromise = getFloorMetrics(new Date(), resolveAllowlist("*"));
  const catalogRows = await prisma.client.findMany({
    where: isAdmin ? undefined : { id: viewer.clientId ?? "" },
    orderBy: { name: "asc" },
    include: { offers: { orderBy: { name: "asc" } } },
  });
  const catalog: ScopeClient[] = catalogRows.map((client) => ({
    id: client.id,
    name: client.name,
    offers: client.offers,
  }));
  const gate = authorizeMetricsRead(viewer, pageClientRequest(viewer, clientIdParam ?? null), catalog);

  if (!gate.ok || gate.scope.kind !== "client") {
    if (isAdmin && catalog.length === 0) {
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
    return (
      <div className="mx-auto max-w-lg px-6 py-16 text-center">
        <h1 className="text-xl font-semibold text-slate-800">Client access required</h1>
        <p className="mt-2 text-slate-600">That client is not available on this login.</p>
      </div>
    );
  }

  const clientId = gate.scope.clientId;
  const client = catalogRows.find((row) => row.id === clientId) ?? null;
  const page = Math.max(1, Number(pageParam) || 1);
  const [submissions, totalCount, floor] = await Promise.all([
    prisma.eodSubmission.findMany({
      where: { clientId },
      include: { caller: true, offer: true },
      orderBy: [{ reportDate: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    prisma.eodSubmission.count({ where: { clientId } }),
    floorPromise,
  ]);

  const read = handleMetricsRead({
    viewer,
    request: pageClientRequest(viewer, clientIdParam ?? null),
    clients: catalog,
    lines: floor.performance,
  });
  if (read.status !== 200 || read.body.clientId !== clientId) {
    return (
      <div className="mx-auto max-w-lg px-6 py-16 text-center">
        <h1 className="text-xl font-semibold text-slate-800">Client access required</h1>
        <p className="mt-2 text-slate-600">That client is not available on this login.</p>
      </div>
    );
  }
  const lines = read.body.performance;
  const totals = read.body.totals;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const pct = (part: number, whole: number) => (whole ? `${((part / whole) * 100).toFixed(1)}%` : "—");
  const pageLink = (target: number) => `/client?page=${target}${isAdmin ? `&clientId=${clientId}` : ""}`;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-600">Client dashboard</p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{client?.name ?? "Your"} results</h1>
          <p className="text-sm text-slate-500">
            The same end-of-day, handoff, and outcome numbers as the caller leaderboard, for this client only.
          </p>
        </div>
        {isAdmin && catalogRows.length > 0 ? (
          <form method="GET" className="flex items-end gap-2">
            <Select name="clientId" defaultValue={clientId} className="w-48" aria-label="Client">
              {catalogRows.map((clientRow) => (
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
        <Tile label="Dials" value={totals.dials} sub="From end-of-day reports" />
        <Tile label="Contacts" value={totals.contacts} sub={`${pct(totals.contacts, totals.dials)} of dials`} />
        <Tile label="Booked calls" value={totals.bookings} sub={`${totals.shows} shows, from handoff forms`} />
        <Tile label="Closes" value={totals.closes} sub={`${pct(totals.closes, totals.shows)} of shows`} />
      </div>

      {gate.scope.offerKeys.length === 0 ? (
        <Card className="p-4 text-sm text-slate-600">
          This client name is not linked to a known offer, so there is nothing to rank yet.
        </Card>
      ) : (
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">By offer</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {gate.scope.offerKeys.map((key) => {
              const offerLines = lines.filter((row) => row.offerKey === key);
              const offerTotals = totalActivity(offerLines);
              return (
                <Card key={key} className="p-4">
                  <p className="font-medium text-slate-900">{offerDisplayName(key)}</p>
                  <dl className="mt-2 grid grid-cols-4 gap-2 text-center">
                    {(
                      [
                        ["dials", offerTotals.dials],
                        ["contacts", offerTotals.contacts],
                        ["booked", offerTotals.bookings],
                        ["closes", offerTotals.closes],
                      ] as const
                    ).map(([label, value]) => (
                      <div key={label}>
                        <dd className="text-lg font-semibold tabular-nums text-slate-900">{value}</dd>
                        <dt className="text-xs capitalize text-slate-400">{label}</dt>
                      </div>
                    ))}
                  </dl>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      <Card>
        <h2 className="mb-1 text-lg font-semibold text-slate-900">Leaderboard</h2>
        <p className="mb-3 text-sm text-slate-500">Callers on this client&apos;s offer only.</p>
        <LeaderboardTable entries={read.body.leaderboard} />
      </Card>

      <Card>
        <h2 className="text-lg font-semibold text-slate-900">Booked calls</h2>
        <p className="mb-3 text-sm text-slate-500">
          Ranked by booked calls from handoff forms. The end-of-day form&apos;s own booked count is not added.
        </p>
        <LeaderboardTable entries={read.body.bookedLeaderboard} />
      </Card>

      {read.body.bookedByOffer.length > 1
        ? read.body.bookedByOffer.map((board) => (
            <Card key={board.offerKey}>
              <h2 className="mb-3 text-lg font-semibold text-slate-900">
                Booked calls · {offerDisplayName(board.offerKey)}
              </h2>
              <LeaderboardTable entries={board.entries} />
            </Card>
          ))
        : null}

      <Card className="p-0">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">End-of-day reports</h2>
            <p className="text-sm text-slate-500">
              Dials and contacts on these rows are the leaderboard source. EOD booked is the self-reported check
              figure and is not the booked-call total.
            </p>
          </div>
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
                  <th className="px-3 py-2.5 text-right">Contacts</th>
                  <th className="px-3 py-2.5 text-right">EOD booked</th>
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
                    <td className="px-3 py-3 text-right tabular-nums text-slate-400">
                      {submission.reportedBookings || submission.sets}
                    </td>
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
                <Link
                  href={pageLink(page - 1)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs hover:bg-slate-50"
                >
                  ← Previous
                </Link>
              ) : null}
              {page < totalPages ? (
                <Link
                  href={pageLink(page + 1)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs hover:bg-slate-50"
                >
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
