import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { Card } from "@/components/ui/Card";
import { getCallerForCurrentUser } from "@/lib/getCallerForCurrentUser";
import { getFloorMetrics } from "@/lib/floorMetrics";
import { allowlistLabel, offerDisplayName, resolveAllowlist } from "@/lib/offers";
import { formatRate } from "@/lib/metrics";

const TH = "border-b border-slate-200 bg-slate-50 px-3 py-2";

export default async function AttributionPage() {
  await auth.protect();
  const admin = await getCallerForCurrentUser();
  if (!admin || admin.role !== "ADMIN") {
    return (
      <div className="mx-auto max-w-lg px-6 py-16 text-center">
        <h1 className="text-xl font-semibold text-slate-800">Admin access required</h1>
      </div>
    );
  }

  const floor = await getFloorMetrics(new Date(), resolveAllowlist("*"));
  const rows = [...floor.performance].sort((a, b) => b.dials - a.dials);

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-6 py-10">
      <div>
        <Link href="/admin" className="text-sm text-slate-500 hover:text-slate-700">
          ← Back to admin
        </Link>
        <h1 className="mt-2 text-2xl font-semibold text-slate-800">Attribution</h1>
        <p className="text-slate-500">
          {allowlistLabel(floor.allowlist)}. Dials and contacts are end-of-day totals. Bookings are handoff
          forms. Shows and closes are logged outcomes. EOD booked is the self-reported check figure and is not
          added to bookings.
        </p>
      </div>

      <Card className="p-0">
        {rows.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">No results for the offers on this board yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className={TH}>Caller</th>
                  <th className={TH}>Offer</th>
                  <th className={`${TH} text-right`}>Dials</th>
                  <th className={`${TH} text-right`}>Contacts</th>
                  <th className={`${TH} text-right`}>Bookings</th>
                  <th className={`${TH} text-right`}>Shows</th>
                  <th className={`${TH} text-right`}>Closes</th>
                  <th className={`${TH} text-right`}>Close rate</th>
                  <th className={`${TH} text-right`}>EOD booked</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={`${row.callerKey}-${row.offerKey}`} className="even:bg-slate-50/60">
                    <td className="px-3 py-1.5 font-medium whitespace-nowrap text-slate-800">{row.callerName}</td>
                    <td className="px-3 py-1.5 whitespace-nowrap">{offerDisplayName(row.offerKey)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{row.dials}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{row.contacts}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{row.bookings}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{row.shows}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{row.closes}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{formatRate(row.closeRate)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-slate-400">{row.reportedBookings}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
