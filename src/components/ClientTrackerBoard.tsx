import Link from "next/link";
import { EodRangeNav } from "@/components/EodRangeNav";
import { Card } from "@/components/ui/Card";
import type { EodRange } from "@/lib/eodDate";
import { EOD_METRIC_FIELDS, EOD_METRIC_LABELS } from "@/lib/eodMetrics";
import type { ClientTracker } from "@/lib/clientTrackers";

export function ClientTrackerBoard({
  range,
  businessDateLabel,
  trackers,
  unattributed,
  rangeHref,
}: {
  range: EodRange;
  businessDateLabel: string;
  trackers: ClientTracker[];
  unattributed: number;
  rangeHref: (range: EodRange) => string;
}) {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-600">Live dashboards</p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Every client</h1>
          <p className="text-sm text-slate-500">
            Business day {businessDateLabel}. Reports submitted before 6:00 AM New York count as the previous day.
          </p>
        </div>
        <EodRangeNav range={range} hrefFor={rangeHref} />
      </div>

      {unattributed > 0 ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          {unattributed} report{unattributed === 1 ? "" : "s"} in this window{" "}
          {unattributed === 1 ? "is" : "are"} not tied to a client, so {unattributed === 1 ? "it stays" : "they stay"} off
          the client logins.{" "}
          <Link href="/admin/submissions" className="font-medium underline">
            Review submissions
          </Link>
        </p>
      ) : null}

      {trackers.length === 0 ? (
        <Card>
          <p className="text-sm text-slate-600">
            No clients yet. Add them in{" "}
            <Link href="/admin?tab=clients" className="text-blue-600 hover:underline">
              Admin
            </Link>
            .
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {trackers.map((tracker) => (
            <Card key={tracker.clientId} className="p-0">
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">{tracker.name}</h2>
                  <p className="text-xs text-slate-500">
                    {tracker.callers.length} caller{tracker.callers.length === 1 ? "" : "s"}
                  </p>
                </div>
                <Link
                  href={`/client?clientId=${tracker.clientId}&range=${range}`}
                  className="text-sm font-medium text-blue-600 hover:underline"
                >
                  Open account
                </Link>
              </div>
              <dl className="grid grid-cols-2 border-t border-slate-100 sm:grid-cols-4">
                {EOD_METRIC_FIELDS.map((field) => (
                  <div key={field} className="px-5 py-3">
                    <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                      {EOD_METRIC_LABELS[field]}
                    </dt>
                    <dd className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
                      {tracker.totals[field].toLocaleString()}
                    </dd>
                  </div>
                ))}
              </dl>
              {tracker.callers.length === 0 ? (
                <p className="border-t border-slate-100 px-5 py-4 text-sm text-slate-500">
                  No callers assigned and no reports in this window.
                </p>
              ) : (
                <div className="overflow-x-auto border-t border-slate-100">
                  <table className="w-full text-left text-sm text-slate-600">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-5 py-2.5">Caller</th>
                        {EOD_METRIC_FIELDS.map((field) => (
                          <th key={field} className="px-3 py-2.5 text-right">
                            {EOD_METRIC_LABELS[field]}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {tracker.callers.map((caller) => (
                        <tr key={caller.callerId}>
                          <td className="px-5 py-2.5 font-medium text-slate-900">{caller.name}</td>
                          {EOD_METRIC_FIELDS.map((field) => (
                            <td key={field} className="px-3 py-2.5 text-right tabular-nums">
                              {caller.sums[field].toLocaleString()}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
