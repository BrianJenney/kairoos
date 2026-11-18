import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { ClientTrackerBoard } from "@/components/ClientTrackerBoard";
import { EodRangeNav } from "@/components/EodRangeNav";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Select } from "@/components/ui/FormControls";
import { buildClientTrackers } from "@/lib/clientTrackers";
import { canLoadAllClients, clientIdForQuery, keepRowsInScope, resolveDashboardScope } from "@/lib/clientScope";
import { eodReportDateFromInstant, formatReportDate, parseEodRange, rangeBounds, type EodRange } from "@/lib/eodDate";
import { EOD_METRIC_FIELDS, EOD_METRIC_LABELS } from "@/lib/eodMetrics";
import { getCallerForCurrentUser } from "@/lib/getCallerForCurrentUser";
import { prisma } from "@/lib/prisma";

const PAGE_SIZE = 25;

export default async function ClientDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; clientId?: string; range?: string }>;
}) {
  await auth.protect();
  const caller = await getCallerForCurrentUser();
  const { page: pageParam, clientId: clientIdParam, range: rangeParam } = await searchParams;
  const viewer = caller ? { role: caller.role, clientId: caller.clientId } : null;
  const scope = resolveDashboardScope(viewer, clientIdParam);
  const range = parseEodRange(rangeParam);
  const now = new Date();
  const businessDateLabel = formatReportDate(eodReportDateFromInstant(now));

  if (!caller || !scope.ok) {
    return (
      <div className="mx-auto max-w-lg px-6 py-16 text-center">
        <h1 className="text-xl font-semibold text-slate-800">Client access required</h1>
        <p className="mt-2 text-slate-600">Ask your Kairoos contact to set up your account.</p>
      </div>
    );
  }

  const signedIn = { role: caller.role, clientId: caller.clientId };

  if (scope.mode === "all") {
    if (!canLoadAllClients(signedIn, scope)) {
      throw new Error("Refusing to load every client.");
    }
    return (
      <AllClients
        range={range}
        businessDateLabel={businessDateLabel}
        now={now}
      />
    );
  }

  const clientId = clientIdForQuery(signedIn, scope);
  const isAdmin = caller.role === "ADMIN";
  const page = Math.max(1, Number(pageParam) || 1);
  const bounds = rangeBounds(range, now);
  const dateFilter = bounds.gte && bounds.lt ? { reportDate: { gte: bounds.gte, lt: bounds.lt } } : {};
  const where = { clientId, ...dateFilter };

  const [client, offers, submissions, totalCount, totals, byOffer, teamLinks, byCaller, allClients] =
    await Promise.all([
      prisma.client.findUnique({ where: { id: clientId } }),
      prisma.offer.findMany({ where: { clientId }, orderBy: { name: "asc" } }),
      prisma.eodSubmission.findMany({
        where,
        include: { caller: true, offer: true },
        orderBy: [{ reportDate: "desc" }, { createdAt: "desc" }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      prisma.eodSubmission.count({ where }),
      prisma.eodSubmission.aggregate({
        where,
        _sum: { dials: true, pickups: true, sets: true, leads: true },
      }),
      prisma.eodSubmission.groupBy({
        by: ["offerId"],
        where,
        _sum: { dials: true, pickups: true, sets: true, leads: true },
      }),
      prisma.callerOffer.findMany({
        where: { offer: { clientId } },
        include: { caller: true, offer: true },
      }),
      prisma.eodSubmission.groupBy({
        by: ["callerId"],
        where,
        _sum: { dials: true, pickups: true, sets: true, leads: true },
      }),
      isAdmin ? prisma.client.findMany({ orderBy: { name: "asc" } }) : Promise.resolve([]),
    ]);

  if (!client) {
    return (
      <div className="mx-auto max-w-lg px-6 py-16 text-center">
        <h1 className="text-xl font-semibold text-slate-800">Client not found</h1>
        {isAdmin ? (
          <p className="mt-2 text-slate-600">
            <Link href="/client" className="text-blue-600 hover:underline">
              Back to every client
            </Link>
          </p>
        ) : (
          <p className="mt-2 text-slate-600">Ask your Kairoos contact to set up your account.</p>
        )}
      </div>
    );
  }

  const visibleSubmissions = keepRowsInScope(submissions, scope);
  const tracker = buildClientTrackers({
    clients: [{ id: client.id, name: client.name }],
    callers: [
      ...teamLinks.map((link) => ({ id: link.caller.id, name: link.caller.name })),
      ...visibleSubmissions.map((submission) => ({ id: submission.caller.id, name: submission.caller.name })),
    ],
    assigned: teamLinks.map((link) => ({
      clientId: link.offer.clientId,
      callerId: link.caller.id,
      callerName: link.caller.name,
    })),
    totals: byCaller.map((row) => ({
      clientId,
      callerId: row.callerId,
      dials: row._sum.dials ?? 0,
      pickups: row._sum.pickups ?? 0,
      sets: row._sum.sets ?? 0,
      leads: row._sum.leads ?? 0,
    })),
  })[0];
  const offerNames = new Map<string, string[]>();
  for (const link of teamLinks) {
    const names = offerNames.get(link.caller.id) ?? [];
    names.push(link.offer.name);
    offerNames.set(link.caller.id, names);
  }

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const dials = totals._sum.dials ?? 0;
  const pickups = totals._sum.pickups ?? 0;
  const sets = totals._sum.sets ?? 0;
  const leads = totals._sum.leads ?? 0;
  const offerName = new Map(offers.map((offer) => [offer.id, offer.name]));
  const rangeDescription =
    range === "today" ? `on ${businessDateLabel}` : range === "7d" ? "over the last 7 business days" : "all time";
  const hrefForRange = (next: EodRange) => {
    const params = new URLSearchParams({ range: next });
    if (isAdmin) params.set("clientId", clientId);
    return `/client?${params}`;
  };
  const pageLink = (target: number) => {
    const params = new URLSearchParams({ page: String(target), range });
    if (isAdmin) params.set("clientId", clientId);
    return `/client?${params}`;
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-600">Client dashboard</p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{client.name}</h1>
          <p className="text-sm text-slate-500">
            Caller results {rangeDescription}. Business days roll at 6:00 AM New York.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <EodRangeNav range={range} hrefFor={hrefForRange} />
          {isAdmin ? (
            <form method="GET" className="flex items-end gap-2">
              <input type="hidden" name="range" value={range} />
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
      </div>

      {isAdmin ? (
        <Link href={`/client?range=${range}`} className="inline-block text-sm text-slate-500 hover:text-slate-800">
          ← Every client
        </Link>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label={EOD_METRIC_LABELS.dials} value={dials} sub={rangeDescription} />
        <Tile label={EOD_METRIC_LABELS.pickups} value={pickups} sub={`${pct(pickups, dials)} of calls`} />
        <Tile label={EOD_METRIC_LABELS.sets} value={sets} sub={`${pct(sets, pickups)} of contacts`} />
        <Tile label={EOD_METRIC_LABELS.leads} value={leads} sub={`${pct(leads, pickups)} of contacts`} />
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
                    {EOD_METRIC_FIELDS.map((key) => (
                      <div key={key}>
                        <dd className="text-lg font-semibold tabular-nums text-slate-900">{row._sum[key] ?? 0}</dd>
                        <dt className="text-xs text-slate-400">{EOD_METRIC_LABELS[key]}</dt>
                      </div>
                    ))}
                  </dl>
                </Card>
              ))}
          </div>
        </section>
      ) : null}

      {tracker && tracker.callers.length > 0 ? (
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">By caller</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {tracker.callers.map((member) => (
              <Card key={member.callerId} className="p-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                    {member.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900">{member.name}</p>
                    <p className="truncate text-xs text-slate-400">
                      {(offerNames.get(member.callerId) ?? []).join(", ") || "No offer assigned"}
                    </p>
                  </div>
                </div>
                <dl className="mt-3 grid grid-cols-4 gap-2 text-center">
                  {EOD_METRIC_FIELDS.map((key) => (
                    <div key={key}>
                      <dd className="text-lg font-semibold tabular-nums text-slate-900">{member.sums[key]}</dd>
                      <dt className="text-xs text-slate-400">{EOD_METRIC_LABELS[key]}</dt>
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
        {visibleSubmissions.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-slate-500">
            No reports {rangeDescription}.
            {range !== "all" ? (
              <>
                {" "}
                <Link href={hrefForRange("all")} className="text-blue-600 hover:underline">
                  Show all time
                </Link>
              </>
            ) : (
              " They'll show up here as soon as callers log them."
            )}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Caller</th>
                  <th className="px-3 py-2.5">Offer</th>
                  {EOD_METRIC_FIELDS.map((field) => (
                    <th key={field} className="px-3 py-2.5 text-right">
                      {EOD_METRIC_LABELS[field]}
                    </th>
                  ))}
                  <th className="px-3 py-2.5">Notes</th>
                  <th className="px-5 py-2.5">Recordings</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleSubmissions.map((submission) => (
                  <tr key={submission.id} className="align-top hover:bg-blue-50/40">
                    <td className="whitespace-nowrap px-5 py-3">{formatReportDate(submission.reportDate)}</td>
                    <td className="whitespace-nowrap px-3 py-3 font-medium text-slate-900">{submission.caller.name}</td>
                    <td className="whitespace-nowrap px-3 py-3">{submission.offer?.name ?? "—"}</td>
                    {EOD_METRIC_FIELDS.map((field) => (
                      <td key={field} className="px-3 py-3 text-right tabular-nums">
                        {submission[field]}
                      </td>
                    ))}
                    <td className="max-w-xs px-3 py-3 text-slate-500">
                      <Narrative submission={submission} />
                    </td>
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

async function AllClients({
  range,
  businessDateLabel,
  now,
}: {
  range: EodRange;
  businessDateLabel: string;
  now: Date;
}) {
  const bounds = rangeBounds(range, now);
  const dateFilter = bounds.gte && bounds.lt ? { reportDate: { gte: bounds.gte, lt: bounds.lt } } : {};
  const [clients, grouped, assignments, callers, unattributed] = await Promise.all([
    prisma.client.findMany({ orderBy: { name: "asc" } }),
    prisma.eodSubmission.groupBy({
      by: ["clientId", "callerId"],
      where: { clientId: { not: null }, ...dateFilter },
      _sum: { dials: true, pickups: true, sets: true, leads: true },
    }),
    prisma.callerOffer.findMany({
      select: {
        callerId: true,
        caller: { select: { name: true } },
        offer: { select: { clientId: true } },
      },
    }),
    prisma.caller.findMany({ where: { role: "CALLER" }, select: { id: true, name: true } }),
    prisma.eodSubmission.count({ where: { clientId: null, ...dateFilter } }),
  ]);

  const trackers = buildClientTrackers({
    clients,
    callers,
    assigned: assignments.map((link) => ({
      clientId: link.offer.clientId,
      callerId: link.callerId,
      callerName: link.caller.name,
    })),
    totals: grouped.map((row) => ({
      clientId: row.clientId,
      callerId: row.callerId,
      dials: row._sum.dials ?? 0,
      pickups: row._sum.pickups ?? 0,
      sets: row._sum.sets ?? 0,
      leads: row._sum.leads ?? 0,
    })),
  });

  return (
    <ClientTrackerBoard
      range={range}
      businessDateLabel={businessDateLabel}
      trackers={trackers}
      unattributed={unattributed}
      rangeHref={(next) => `/client?range=${next}`}
    />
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

function pct(part: number, whole: number) {
  return whole ? `${((part / whole) * 100).toFixed(1)}%` : "—";
}

function Narrative({
  submission,
}: {
  submission: {
    notes: string | null;
    observations: string | null;
    problems: string | null;
    wins: string | null;
    objections: string | null;
  };
}) {
  const parts: [string, string][] = (
    [
      ["Observations", submission.observations],
      ["Problems", submission.problems],
      ["Wins", submission.wins],
      ["Objections", submission.objections],
    ] as [string, string | null][]
  ).flatMap(([label, value]) => (value ? [[label, value]] : []));

  if (parts.length === 0) return submission.notes ?? "—";
  return (
    <div className="space-y-1">
      {parts.map(([label, value]) => (
        <p key={label}>
          <span className="font-medium text-slate-700">{label}: </span>
          {value}
        </p>
      ))}
      {submission.notes ? <p>{submission.notes}</p> : null}
    </div>
  );
}
