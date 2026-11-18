import Link from "next/link";
import type { EodRange } from "@/lib/eodDate";

const RANGES: { id: EodRange; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "7d", label: "7 days" },
  { id: "all", label: "All" },
];

export function EodRangeNav({
  range,
  hrefFor,
}: {
  range: EodRange;
  hrefFor: (range: EodRange) => string;
}) {
  return (
    <nav aria-label="Date range" className="flex gap-1 rounded-lg bg-slate-100 p-1">
      {RANGES.map((item) => {
        const selected = range === item.id;
        return (
          <Link
            key={item.id}
            href={hrefFor(item.id)}
            aria-current={selected ? "page" : undefined}
            className={`rounded-md px-3 py-1 text-sm font-medium ${
              selected ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
