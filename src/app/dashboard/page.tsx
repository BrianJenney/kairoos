import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Label, Select, TextInput, Textarea } from "@/components/ui/FormControls";
import { getCallerForCurrentUser } from "@/lib/getCallerForCurrentUser";
import { getFloorMetrics, listLoggableBookings } from "@/lib/floorMetrics";
import { allowlistLabel, resolveAllowlist } from "@/lib/offers";
import { prisma } from "@/lib/prisma";
import { FloorBoard } from "@/components/FloorBoard";
import { submitEod } from "@/app/dashboard/actions";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  await auth.protect();
  const caller = await getCallerForCurrentUser();

  if (!caller) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-16 text-center">
        <h1 className="text-xl font-semibold text-slate-800">
          You&apos;re not set up yet
        </h1>
        <p className="mt-2 text-slate-600">
          Ask an admin to add you as a caller using the email address you signed in with.
        </p>
      </div>
    );
  }

  if (caller.role === "CLIENT") redirect("/client");

  const { tab: tabParam } = await searchParams;
  const tab = tabParam === "leaderboard" ? "leaderboard" : "performance";
  const [recentSubmissions, floor, bookings] = await Promise.all([
    prisma.eodSubmission.findMany({
      where: { callerId: caller.id },
      orderBy: { reportDate: "desc" },
      take: 14,
    }),
    getFloorMetrics(new Date(), resolveAllowlist("*")),
    listLoggableBookings(caller),
  ]);

  const dialsThisPeriod = recentSubmissions.reduce(
    (total, submission) => total + submission.dials,
    0,
  );
  const [payoutStructure, assignments] = await Promise.all([
    caller.payoutStructureId
      ? prisma.payoutStructure.findUnique({ where: { id: caller.payoutStructureId } })
      : null,
    prisma.callerOffer.findMany({
      where: { callerId: caller.id },
      include: { offer: { include: { client: true } } },
    }),
  ]);
  const offerLabels = assignments.map(({ offer }) => ({
    id: offer.id,
    label: `${offer.client.name} — ${offer.name}`,
  }));

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-6 py-10">
      <div>
        <h1 className="text-2xl font-semibold text-slate-800">
          Welcome back, {caller.name}
        </h1>
        <p className="text-slate-500">Here&apos;s how you&apos;re doing.</p>
        <p className="mt-1 text-sm text-slate-500">
          Working: {offerLabels.length > 0 ? offerLabels.map((o) => o.label).join(", ") : "Not yet assigned to a client"}
        </p>
      </div>

      <Card>
        <h2 className="mb-4 text-lg font-semibold text-slate-800">
          Submit end-of-day report
        </h2>
        <form action={submitEod} className="space-y-3">
          {offerLabels.length > 1 ? (
            <div>
              <Label htmlFor="offerId">Client / offer</Label>
              <Select id="offerId" name="offerId" required className="max-w-xs">
                <option value="">Choose…</option>
                {offerLabels.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}
          <div>
            <Label htmlFor="reportDate">Date</Label>
            <TextInput
              id="reportDate"
              name="reportDate"
              type="date"
              defaultValue={new Date().toISOString().slice(0, 10)}
              className="max-w-xs"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <Label htmlFor="dials">Dials</Label>
              <TextInput id="dials" name="dials" type="number" min={0} defaultValue={0} required />
            </div>
            <div>
              <Label htmlFor="pickups">Pickups</Label>
              <TextInput id="pickups" name="pickups" type="number" min={0} defaultValue={0} required />
            </div>
            <div>
              <Label htmlFor="sets">Booked (reported)</Label>
              <TextInput id="sets" name="sets" type="number" min={0} defaultValue={0} required />
            </div>
            <div>
              <Label htmlFor="leads">Leads</Label>
              <TextInput id="leads" name="leads" type="number" min={0} defaultValue={0} required />
            </div>
          </div>
          <div>
            <Label htmlFor="notes">Notes</Label>
            <Textarea id="notes" name="notes" rows={2} placeholder="Anything worth flagging?" />
          </div>
          <div>
            <Label htmlFor="recordingLinks">Recording links</Label>
            <Textarea
              id="recordingLinks"
              name="recordingLinks"
              rows={2}
              placeholder={"One link per line, e.g.\nhttps://...\nhttps://..."}
            />
          </div>
          <Button type="submit" variant="primary">
            Submit
          </Button>
        </form>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <p className="text-sm text-slate-500">Dials (last 14 days)</p>
          <p className="text-3xl font-semibold text-slate-800">
            {dialsThisPeriod}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Minimum {caller.dialTargetMinimum} &middot; Goal{" "}
            {caller.dialTargetGoal}
          </p>
        </Card>
        <Card>
          <p className="text-sm text-slate-500">Status</p>
          <p className="text-3xl font-semibold text-slate-800">
            {dialsThisPeriod >= caller.dialTargetGoal
              ? "On target"
              : dialsThisPeriod >= caller.dialTargetMinimum
                ? "Above minimum"
                : "Below minimum"}
          </p>
        </Card>
        <Card>
          <p className="text-sm text-slate-500">Payout structure</p>
          <p className="text-lg font-semibold text-slate-800">
            {payoutStructure?.name ?? "Not assigned"}
          </p>
          {payoutStructure ? (
            <p className="mt-1 text-xs text-slate-400">
              Base ${payoutStructure.baseRate} &middot; ${payoutStructure.ratePerSet}/set &middot; $
              {payoutStructure.ratePerLead}/lead
            </p>
          ) : null}
        </Card>
      </div>

      <FloorBoard
        tab={tab}
        hrefFor={(next) => `/dashboard?tab=${next}`}
        performance={floor.performance}
        leaderboard={floor.leaderboard}
        bookedLeaderboard={floor.bookedLeaderboard}
        bookedByOffer={floor.bookedByOffer}
        pilotLabel={allowlistLabel(floor.allowlist)}
        yesterday={floor.yesterday}
        reconciledYesterday={floor.reconciledYesterday}
        unmatched={floor.unmatched}
        bookings={bookings.map((booking) => ({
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

      <Card>
        <h2 className="mb-4 text-lg font-semibold text-slate-800">
          Recent end-of-day reports
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-600">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Dials</th>
                <th className="px-3 py-2">Pickups</th>
                <th className="px-3 py-2">Booked (reported)</th>
                <th className="px-3 py-2">Leads</th>
                <th className="px-3 py-2">Notes</th>
              </tr>
            </thead>
            <tbody>
              {recentSubmissions.map((submission) => (
                <tr key={submission.id} className="border-b border-slate-100">
                  <td className="px-3 py-2">
                    {submission.reportDate.toLocaleDateString()}
                  </td>
                  <td className="px-3 py-2">{submission.dials}</td>
                  <td className="px-3 py-2">{submission.pickups}</td>
                  <td className="px-3 py-2">{submission.reportedBookings || submission.sets}</td>
                  <td className="px-3 py-2">{submission.leads}</td>
                  <td className="px-3 py-2 text-slate-500">{submission.notes ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
