import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { getCallerForCurrentUser } from "@/lib/getCallerForCurrentUser";
import { prisma } from "@/lib/prisma";
import { getFloorMetrics, listLoggableBookings } from "@/lib/floorMetrics";
import { boardsFromLines } from "@/lib/metrics";
import { allOffers, allowlistLabel, offerByKey, resolveAllowlist } from "@/lib/offers";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Label, Select, TextInput } from "@/components/ui/FormControls";
import { FloorBoard } from "@/components/FloorBoard";
import {
  claimFirstAdmin,
  createCaller,
  createClient,
  createOffer,
  createPayoutStructure,
  deleteCaller,
  deleteClient,
  deleteOffer,
  inviteAdmin,
  inviteClientUser,
  updateCaller,
  updateOffer,
} from "@/app/admin/actions";

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; tab?: string; board?: string; offer?: string }>;
}) {
  await auth.protect();
  const caller = await getCallerForCurrentUser();

  if (!caller || caller.role !== "ADMIN") {
    const existingAdminCount = await prisma.caller.count({
      where: { role: "ADMIN" },
    });

    if (existingAdminCount === 0) {
      return (
        <div className="mx-auto max-w-lg px-6 py-16 text-center">
          <h1 className="text-xl font-semibold text-slate-800">
            No admin has been set up yet
          </h1>
          <p className="mt-2 text-slate-600">
            You&apos;re the first person here — claim admin access to get started.
          </p>
          <form action={claimFirstAdmin} className="mt-6">
            <Button type="submit" variant="primary">
              Claim admin access
            </Button>
          </form>
        </div>
      );
    }

    return (
      <div className="mx-auto max-w-lg px-6 py-16 text-center">
        <h1 className="text-xl font-semibold text-slate-800">
          Admin access required
        </h1>
        <p className="mt-2 text-slate-600">
          Ask an existing admin to invite you.
        </p>
      </div>
    );
  }

  const { q, tab: tabParam, board: boardParam, offer: offerParam } = await searchParams;
  const tab = TABS.some((t) => t.id === tabParam) ? tabParam! : "overview";
  const board = boardParam === "leaderboard" ? "leaderboard" : "performance";
  const offerKey = offerParam && offerByKey(offerParam) ? offerParam : null;

  const needsFloor = tab === "overview" || tab === "people";
  const [allPeople, payoutStructures, floor, bookings, clients] = await Promise.all([
    prisma.caller.findMany({
      orderBy: { name: "asc" },
      include: { offerLinks: { select: { offerId: true } } },
    }),
    prisma.payoutStructure.findMany({ orderBy: { name: "asc" } }),
    needsFloor ? getFloorMetrics(new Date(), resolveAllowlist("*")) : Promise.resolve(null),
    tab === "overview" ? listLoggableBookings(caller, resolveAllowlist("*")) : Promise.resolve([]),
    prisma.client.findMany({
      orderBy: { name: "asc" },
      include: { offers: { orderBy: { name: "asc" } } },
    }),
  ]);

  const links = await prisma.callerOffer.findMany({
    include: {
      caller: { select: { id: true, name: true } },
      offer: { select: { name: true, clientId: true } },
    },
  });

  const visibleLines = floor
    ? floor.performance.filter((row) => !offerKey || row.offerKey === offerKey)
    : [];
  const boards = boardsFromLines(visibleLines);
  const dialsByCallerId = new Map(
    (floor?.leaderboard ?? []).flatMap((entry) =>
      entry.callerId ? [[entry.callerId, entry.dials] as const] : [],
    ),
  );
  const totalDials = boards.leaderboard.reduce((sum, entry) => sum + entry.dials, 0);
  const offerCount = clients.reduce((sum, c) => sum + c.offers.length, 0);
  const offerLabelById = new Map(
    clients.flatMap((c) => c.offers.map((o) => [o.id, `${c.name} — ${o.name}`] as const)),
  );
  const clientNameById = new Map(clients.map((c) => [c.id, c.name]));
  const needle = q?.toLowerCase();
  const people = needle
    ? allPeople.filter(
        (p) => p.name.toLowerCase().includes(needle) || p.email.toLowerCase().includes(needle),
      )
    : allPeople;
  const admins = allPeople.filter((p) => p.role === "ADMIN");
  const callerCount = allPeople.filter((p) => p.role !== "CLIENT").length;
  const counts: Record<string, number | undefined> = {
    people: allPeople.length,
    clients: clients.length,
    payouts: payoutStructures.length,
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Admin</h1>
          <p className="text-sm text-slate-500">Manage your team, clients, offers and payouts.</p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/admin/submissions"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Submissions
          </Link>
          <Link
            href="/admin/attribution"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Attribution
          </Link>
          <Link
            href="/admin/directory"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Client directory
          </Link>
        </div>
      </div>

      <nav className="flex gap-1 overflow-x-auto border-b border-slate-200" aria-label="Admin sections">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={t.id === "overview" ? "/admin" : `/admin?tab=${t.id}`}
            aria-current={tab === t.id ? "page" : undefined}
            className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
              tab === t.id
                ? "border-blue-600 text-blue-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {t.label}
            {counts[t.id] !== undefined ? (
              <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">
                {counts[t.id]}
              </span>
            ) : null}
          </Link>
        ))}
      </nav>

      {tab === "overview" ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Team members" value={callerCount} />
            <Stat label="Clients" value={clients.length} />
            <Stat label="Offers" value={offerCount} />
            <Stat label={offerKey ? "Dials on this offer" : "Total dials"} value={totalDials.toLocaleString()} />
          </div>
          {floor ? (
          <>
          <form method="GET" className="flex items-end gap-2">
            <input type="hidden" name="board" value={board} />
            <Select name="offer" defaultValue={offerKey ?? ""} aria-label="Offer">
              <option value="">All offers</option>
              {allOffers().map((offer) => (
                <option key={offer.key} value={offer.key}>
                  {offer.canonical}
                </option>
              ))}
            </Select>
            <Button type="submit" variant="secondary" size="sm">
              Filter
            </Button>
          </form>
          <FloorBoard
            tab={board}
            hrefFor={(next) => `/admin?board=${next}${offerKey ? `&offer=${offerKey}` : ""}`}
            performance={boards.performance}
            leaderboard={boards.leaderboard}
            bookedLeaderboard={boards.bookedLeaderboard}
            bookedByOffer={boards.bookedByOffer}
            pilotLabel={offerKey ? offerByKey(offerKey)?.canonical ?? offerKey : allowlistLabel(floor.allowlist)}
            yesterday={floor.yesterday}
            reconciledYesterday={floor.reconciledYesterday}
            unmatched={offerKey ? floor.unmatched.filter((row) => row.offerKey === offerKey) : floor.unmatched}
            bookings={bookings.filter((booking) => !offerKey || booking.offerKey === offerKey).map((booking) => ({
              id: booking.id,
              offerKey: booking.offerKey,
              prospectName: booking.prospectName,
              prospectEmail: booking.prospectEmail,
              setterName: booking.setter?.name ?? booking.setterName,
              appointmentText: booking.appointmentText,
              outcome: booking.outcome,
              reportDate: booking.reportDate.toISOString().slice(0, 10),
            }))}
          />
          </>
          ) : null}
        </>
      ) : null}

      {tab === "people" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <form method="GET" className="flex items-center gap-2">
              <input type="hidden" name="tab" value="people" />
              <TextInput
                type="search"
                name="q"
                defaultValue={q ?? ""}
                placeholder="Search name or email"
                className="w-64"
              />
              <Button type="submit" variant="secondary" size="sm">
                Search
              </Button>
              {q ? (
                <Link href="/admin?tab=people" className="text-sm text-slate-500 hover:text-slate-800">
                  Clear
                </Link>
              ) : null}
            </form>
            <details className="group relative">
              <summary className="cursor-pointer list-none rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700">
                + Add caller
              </summary>
              <Card className="absolute right-0 z-10 mt-2 w-80 shadow-lg">
                <form action={createCaller} className="space-y-3">
                  <div>
                    <Label htmlFor="name">Name</Label>
                    <TextInput id="name" name="name" required />
                  </div>
                  <div>
                    <Label htmlFor="email">Email</Label>
                    <TextInput id="email" name="email" type="email" required />
                  </div>
                  <div className="flex gap-3">
                    <div className="flex-1">
                      <Label htmlFor="dialTargetMinimum">Min dials</Label>
                      <TextInput id="dialTargetMinimum" name="dialTargetMinimum" type="number" defaultValue={0} />
                    </div>
                    <div className="flex-1">
                      <Label htmlFor="dialTargetGoal">Goal dials</Label>
                      <TextInput id="dialTargetGoal" name="dialTargetGoal" type="number" defaultValue={0} />
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="payoutStructureId">Payout structure</Label>
                    <Select id="payoutStructureId" name="payoutStructureId">
                      <option value="">No payout</option>
                      {payoutStructures.map((structure) => (
                        <option key={structure.id} value={structure.id}>
                          {structure.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <Button type="submit" variant="primary" className="w-full">
                    Add caller
                  </Button>
                </form>
              </Card>
            </details>
          </div>

          <Card className="divide-y divide-slate-100 p-0">
            {people.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">No one matches.</p>
            ) : (
              people.map((row) => {
                const assigned =
                  row.role === "CLIENT"
                    ? row.clientId
                      ? [clientNameById.get(row.clientId) ?? "Unknown client"]
                      : []
                    : row.offerLinks.map((l) => offerLabelById.get(l.offerId) ?? "Unknown offer");
                return (
                  <div key={row.id} className="p-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                        {row.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/admin/callers/${row.id}`}
                            className="font-medium text-slate-900 hover:text-blue-600"
                          >
                            {row.name}
                          </Link>
                          <Badge tone={ROLE_TONE[row.role]}>{row.role.toLowerCase()}</Badge>
                          {row.clerkUserId.startsWith("pending:") ? (
                            <Badge tone="amber">invited</Badge>
                          ) : null}
                        </div>
                        <p className="truncate text-sm text-slate-500">{row.email}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-lg font-semibold tabular-nums text-slate-900">
                          {(dialsByCallerId.get(row.id) ?? 0).toLocaleString()}
                        </p>
                        <p className="text-xs text-slate-400">dials all-time</p>
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5 pl-12">
                      {assigned.length === 0 ? (
                        <span className="text-xs text-slate-400">Not assigned to a client</span>
                      ) : (
                        assigned.map((label) => (
                          <Badge key={label} tone="blue">
                            {label}
                          </Badge>
                        ))
                      )}
                    </div>
                    <details className="mt-3 pl-12">
                      <summary className="cursor-pointer text-sm font-medium text-blue-600 hover:text-blue-800">
                        Edit
                      </summary>
                      <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50/60 p-4">
                        <form
                          key={row.updatedAt.getTime()}
                          action={updateCaller}
                          className="space-y-4"
                        >
                          <input type="hidden" name="callerId" value={row.id} />
                          <div className="grid gap-3 sm:grid-cols-3">
                            <div>
                              <Label htmlFor={`role-${row.id}`}>Role</Label>
                              <Select id={`role-${row.id}`} name="role" defaultValue={row.role}>
                                <option value="CALLER">Caller</option>
                                <option value="CLOSER">Closer</option>
                                <option value="ADMIN">Admin</option>
                                <option value="CLIENT">Client</option>
                              </Select>
                            </div>
                            <div>
                              <Label htmlFor={`roster-email-${row.id}`}>Roster email</Label>
                              <TextInput
                                id={`roster-email-${row.id}`}
                                name="rosterEmail"
                                type="email"
                                defaultValue={row.rosterEmail ?? ""}
                                placeholder="PAS FORM email"
                              />
                            </div>
                            <div>
                              <Label htmlFor={`roster-status-${row.id}`}>Roster status</Label>
                              <Select
                                id={`roster-status-${row.id}`}
                                name="rosterStatus"
                                defaultValue={row.rosterStatus ?? ""}
                              >
                                <option value="">Not set</option>
                                <option value="ACTIVE">Active</option>
                                <option value="ONBOARDING">Onboarding</option>
                                <option value="RAMP_UP">Ramp up</option>
                                <option value="REACHED_OUT">Reached out</option>
                              </Select>
                            </div>
                          </div>
                          <p className="text-xs text-slate-400">
                            Column I onboarding status. Active, Onboarding, and Ramp up are on the floor. On Offer = Left means they left. Column I is not a Left flag.
                          </p>
                          <div className="grid gap-3 sm:grid-cols-3">
                            <div>
                              <Label htmlFor={`min-${row.id}`}>Min dials</Label>
                              <TextInput
                                id={`min-${row.id}`}
                                type="number"
                                name="dialTargetMinimum"
                                defaultValue={row.dialTargetMinimum}
                              />
                            </div>
                            <div>
                              <Label htmlFor={`goal-${row.id}`}>Goal dials</Label>
                              <TextInput
                                id={`goal-${row.id}`}
                                type="number"
                                name="dialTargetGoal"
                                defaultValue={row.dialTargetGoal}
                              />
                            </div>
                            <div>
                              <Label htmlFor={`pay-${row.id}`}>Payout</Label>
                              <Select
                                id={`pay-${row.id}`}
                                name="payoutStructureId"
                                defaultValue={row.payoutStructureId ?? ""}
                              >
                                <option value="">No payout</option>
                                {payoutStructures.map((structure) => (
                                  <option key={structure.id} value={structure.id}>
                                    {structure.name}
                                  </option>
                                ))}
                              </Select>
                            </div>
                          </div>
                          {row.role === "CLIENT" ? (
                            <div className="max-w-xs">
                              <Label htmlFor={`client-${row.id}`}>Client</Label>
                              <Select
                                id={`client-${row.id}`}
                                name="clientId"
                                defaultValue={row.clientId ?? ""}
                              >
                                <option value="">No client</option>
                                {clients.map((clientRow) => (
                                  <option key={clientRow.id} value={clientRow.id}>
                                    {clientRow.name}
                                  </option>
                                ))}
                              </Select>
                            </div>
                          ) : (
                            <fieldset>
                              <legend className="mb-1 text-sm font-medium text-slate-700">
                                Works on (pick any number of offers)
                              </legend>
                              {clients.length === 0 ? (
                                <p className="text-sm text-slate-400">Add a client and offer first.</p>
                              ) : (
                                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                  {clients.map((clientRow) => (
                                    <div key={clientRow.id} className="rounded-lg border border-slate-200 bg-white p-3">
                                      <p className="mb-1.5 text-sm font-medium text-slate-900">
                                        {clientRow.name}
                                      </p>
                                      {clientRow.offers.length === 0 ? (
                                        <p className="text-xs text-slate-400">No offers yet</p>
                                      ) : (
                                        clientRow.offers.map((offer) => (
                                          <label
                                            key={offer.id}
                                            className="flex items-center gap-2 py-0.5 text-sm text-slate-700"
                                          >
                                            <input
                                              type="checkbox"
                                              name="offerIds"
                                              value={offer.id}
                                              defaultChecked={row.offerLinks.some(
                                                (link) => link.offerId === offer.id,
                                              )}
                                              className="h-4 w-4 rounded border-slate-300"
                                            />
                                            {offer.name}
                                          </label>
                                        ))
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </fieldset>
                          )}
                          <div className="flex justify-end">
                            <Button type="submit" size="sm">
                              Save changes
                            </Button>
                          </div>
                        </form>
                        <form action={deleteCaller} className="mt-2 border-t border-slate-200 pt-3">
                          <input type="hidden" name="callerId" value={row.id} />
                          <Button type="submit" size="sm" variant="danger">
                            Remove {row.name}
                          </Button>
                        </form>
                      </div>
                    </details>
                  </div>
                );
              })
            )}
          </Card>
        </div>
      ) : null}

      {tab === "clients" ? (
        <div className="space-y-4">
          <Card>
            <form action={createClient} className="flex flex-wrap items-end gap-2">
              <div className="min-w-[14rem] flex-1">
                <Label htmlFor="clientName">New client</Label>
                <TextInput id="clientName" name="name" placeholder="Company name" required />
              </div>
              <Button type="submit">Add client</Button>
            </form>
          </Card>

          {clients.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">No clients yet. Add your first one above.</p>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {clients.map((clientRow) => {
                const contacts = allPeople.filter(
                  (p) => p.role === "CLIENT" && p.clientId === clientRow.id,
                );
                const team = [
                  ...new Map(
                    links
                      .filter((l) => l.offer.clientId === clientRow.id)
                      .map((l) => [l.caller.id, l.caller] as const),
                  ).values(),
                ].map((member) => ({
                  ...member,
                  offers: links
                    .filter((l) => l.caller.id === member.id && l.offer.clientId === clientRow.id)
                    .map((l) => l.offer.name),
                  otherClients: [
                    ...new Set(
                      links
                        .filter((l) => l.caller.id === member.id && l.offer.clientId !== clientRow.id)
                        .map((l) => clientNameById.get(l.offer.clientId) ?? "?"),
                    ),
                  ],
                }));
                return (
                  <Card key={clientRow.id} className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h2 className="text-lg font-semibold text-slate-900">{clientRow.name}</h2>
                        <p className="text-xs text-slate-500">
                          {clientRow.offers.length} offer{clientRow.offers.length === 1 ? "" : "s"} ·{" "}
                          {team.length} caller{team.length === 1 ? "" : "s"} ·{" "}
                          {contacts.length} contact{contacts.length === 1 ? "" : "s"}
                        </p>
                      </div>
                      <form action={deleteClient}>
                        <input type="hidden" name="clientId" value={clientRow.id} />
                        <Button type="submit" size="sm" variant="danger">
                          Delete client
                        </Button>
                      </form>
                    </div>

                    <div>
                      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Offers</h3>
                      <div className="space-y-2">
                        {clientRow.offers.length === 0 ? (
                          <p className="text-sm text-slate-400">No offers yet.</p>
                        ) : (
                          clientRow.offers.map((offer) => (
                            <div key={offer.id} className="flex items-center gap-2">
                              <form action={updateOffer} className="flex flex-1 items-center gap-2">
                                <input type="hidden" name="offerId" value={offer.id} />
                                <TextInput name="name" defaultValue={offer.name} aria-label="Offer name" required />
                                <Button type="submit" size="sm" variant="secondary">
                                  Save
                                </Button>
                              </form>
                              <form action={deleteOffer}>
                                <input type="hidden" name="offerId" value={offer.id} />
                                <Button type="submit" size="sm" variant="danger">
                                  Delete
                                </Button>
                              </form>
                            </div>
                          ))
                        )}
                        <form action={createOffer} className="flex items-center gap-2 pt-1">
                          <input type="hidden" name="clientId" value={clientRow.id} />
                          <TextInput name="name" placeholder="New offer name" aria-label="New offer name" required />
                          <Button type="submit" size="sm">
                            Add offer
                          </Button>
                        </form>
                      </div>
                    </div>

                    <div>
                      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Team</h3>
                      {team.length === 0 ? (
                        <p className="text-sm text-slate-400">No callers assigned yet.</p>
                      ) : (
                        <ul className="space-y-1.5 text-sm text-slate-700">
                          {team.map((member) => (
                            <li key={member.id} className="flex flex-wrap items-center gap-1.5">
                              <Link href={`/admin/callers/${member.id}`} className="font-medium hover:text-blue-600">
                                {member.name}
                              </Link>
                              <span className="text-xs text-slate-400">{member.offers.join(", ")}</span>
                              {member.otherClients.length > 0 ? (
                                <Badge tone="violet">also: {member.otherClients.join(", ")}</Badge>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div>
                      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Client contacts
                      </h3>
                      {contacts.length > 0 ? (
                        <ul className="mb-2 space-y-1 text-sm text-slate-700">
                          {contacts.map((c) => (
                            <li key={c.id} className="flex items-center gap-2">
                              {c.name} <span className="text-slate-400">{c.email}</span>
                              {c.clerkUserId.startsWith("pending:") ? <Badge tone="amber">invited</Badge> : null}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      <form action={inviteClientUser} className="flex flex-wrap items-center gap-2">
                        <input type="hidden" name="clientId" value={clientRow.id} />
                        <TextInput name="name" placeholder="Name" aria-label="Contact name" required className="w-32" />
                        <TextInput
                          name="email"
                          type="email"
                          placeholder="Email"
                          aria-label="Contact email"
                          required
                          className="min-w-[10rem] flex-1"
                        />
                        <Button type="submit" size="sm" variant="secondary">
                          Invite
                        </Button>
                      </form>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {tab === "payouts" ? (
        <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
          <Card className="p-0">
            {payoutStructures.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">No payout structures yet.</p>
            ) : (
              <table className="w-full text-left text-sm text-slate-600">
                <thead className="text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3 text-right">Base</th>
                    <th className="px-4 py-3 text-right">Per set</th>
                    <th className="px-4 py-3 text-right">Per lead</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payoutStructures.map((structure) => (
                    <tr key={structure.id}>
                      <td className="px-4 py-3 font-medium text-slate-900">{structure.name}</td>
                      <td className="px-4 py-3 text-right tabular-nums">${structure.baseRate}</td>
                      <td className="px-4 py-3 text-right tabular-nums">${structure.ratePerSet}</td>
                      <td className="px-4 py-3 text-right tabular-nums">${structure.ratePerLead}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
          <Card>
            <h2 className="mb-4 text-lg font-semibold text-slate-900">New structure</h2>
            <form action={createPayoutStructure} className="space-y-3">
              <div>
                <Label htmlFor="structureName">Name</Label>
                <TextInput id="structureName" name="name" required />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <Label htmlFor="baseRate">Base</Label>
                  <TextInput id="baseRate" name="baseRate" type="number" step="0.01" defaultValue={0} />
                </div>
                <div>
                  <Label htmlFor="ratePerSet">Per set</Label>
                  <TextInput id="ratePerSet" name="ratePerSet" type="number" step="0.01" defaultValue={0} />
                </div>
                <div>
                  <Label htmlFor="ratePerLead">Per lead</Label>
                  <TextInput id="ratePerLead" name="ratePerLead" type="number" step="0.01" defaultValue={0} />
                </div>
              </div>
              <Button type="submit" className="w-full">
                Add structure
              </Button>
            </form>
          </Card>
        </div>
      ) : null}

      {tab === "access" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <h2 className="mb-4 text-lg font-semibold text-slate-900">Admins</h2>
            <ul className="space-y-2 text-sm">
              {admins.map((a) => (
                <li key={a.id} className="flex items-center gap-2">
                  <span className="font-medium text-slate-900">{a.name}</span>
                  <span className="text-slate-400">{a.email}</span>
                  {a.clerkUserId.startsWith("pending:") ? <Badge tone="amber">invited</Badge> : null}
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <h2 className="mb-4 text-lg font-semibold text-slate-900">Invite an admin</h2>
            <form action={inviteAdmin} className="space-y-3">
              <div>
                <Label htmlFor="adminName">Name</Label>
                <TextInput id="adminName" name="name" required />
              </div>
              <div>
                <Label htmlFor="adminEmail">Email</Label>
                <TextInput id="adminEmail" name="email" type="email" required />
              </div>
              <Button type="submit" className="w-full">
                Send invite
              </Button>
            </form>
          </Card>
        </div>
      ) : null}
    </div>
  );
}

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "people", label: "People" },
  { id: "clients", label: "Clients & offers" },
  { id: "payouts", label: "Payouts" },
  { id: "access", label: "Admins" },
];

const ROLE_TONE = { ADMIN: "violet", CALLER: "slate", CLIENT: "green", CLOSER: "blue" } as const;

const TONES = {
  slate: "bg-slate-100 text-slate-700",
  violet: "bg-violet-100 text-violet-700",
  green: "bg-emerald-100 text-emerald-700",
  amber: "bg-amber-100 text-amber-800",
  blue: "bg-blue-50 text-blue-700",
};

function Badge({ tone, children }: { tone: keyof typeof TONES; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>
      {children}
    </span>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{value}</p>
    </Card>
  );
}
