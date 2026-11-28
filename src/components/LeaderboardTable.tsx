import { formatRate, type LeaderboardEntry } from "@/lib/metrics";

export function LeaderboardTable({ entries }: { entries: LeaderboardEntry[] }) {
  if (entries.length === 0) {
    return <p className="text-sm text-slate-500">No results for the offers on this board yet.</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm text-slate-600">
        <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-3 py-2">Rank</th>
            <th className="px-3 py-2">Caller</th>
            <th className="px-3 py-2 text-right">Dials</th>
            <th className="px-3 py-2 text-right">Contacts</th>
            <th className="px-3 py-2 text-right">Bookings</th>
            <th className="px-3 py-2 text-right">Shows</th>
            <th className="px-3 py-2 text-right">Closes</th>
            <th className="px-3 py-2 text-right">Close rate</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {entries.map((entry, index) => (
            <tr key={entry.callerKey} className="even:bg-slate-50/60 hover:bg-blue-50/60">
              <td className="px-3 py-2 tabular-nums text-slate-500">{index + 1}</td>
              <td className="px-3 py-2 font-medium whitespace-nowrap text-slate-800">{entry.name}</td>
              <td className="px-3 py-2 text-right tabular-nums">{entry.dials}</td>
              <td className="px-3 py-2 text-right tabular-nums">{entry.contacts}</td>
              <td className="px-3 py-2 text-right tabular-nums">{entry.bookings}</td>
              <td className="px-3 py-2 text-right tabular-nums">{entry.shows}</td>
              <td className="px-3 py-2 text-right tabular-nums">{entry.closes}</td>
              <td className="px-3 py-2 text-right tabular-nums">{formatRate(entry.closeRate)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
