interface LeaderboardEntry {
  name: string;
  dials: number;
  sets: number;
}

export function LeaderboardTable({ entries }: { entries: LeaderboardEntry[] }) {
  if (entries.length === 0) {
    return <p className="text-sm text-slate-500">No submissions yet.</p>;
  }

  return (
    <table className="w-full text-left text-sm text-slate-600">
      <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
        <tr>
          <th className="px-3 py-2">Rank</th>
          <th className="px-3 py-2">Caller</th>
          <th className="px-3 py-2 text-right">Dials</th>
          <th className="px-3 py-2 text-right">Sets</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {entries.map((entry, index) => (
          <tr key={entry.name} className="even:bg-slate-50/60 hover:bg-blue-50/60">
            <td className="px-3 py-2 tabular-nums text-slate-500">{index + 1}</td>
            <td className="px-3 py-2 font-medium whitespace-nowrap text-slate-800">
              {entry.name}
            </td>
            <td className="px-3 py-2 text-right tabular-nums">{entry.dials}</td>
            <td className="px-3 py-2 text-right tabular-nums">{entry.sets}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
