import { offerAllowed, offerByKey, type OfferAllowlist } from "@/lib/offers";

export const BOOKING_OUTCOMES = ["SHOWED", "NO_SHOW", "CLOSED", "LOST"] as const;
export type BookingOutcome = (typeof BOOKING_OUTCOMES)[number];

export interface DailySourceEod {
  callerKey: string;
  callerId: string | null;
  callerName: string;
  offerKey: string;
  reportDate: string;
  dials: number;
  contacts: number;
  reportedBookings: number;
  excluded?: boolean;
}

export interface DailySourceBooking {
  callerKey: string;
  callerId: string | null;
  callerName: string;
  offerKey: string;
  reportDate: string;
  outcome: BookingOutcome | null;
  excluded?: boolean;
}

export interface DailyPerformanceRow {
  callerKey: string;
  callerId: string | null;
  callerName: string;
  offerKey: string;
  reportDate: string;
  dials: number;
  contacts: number;
  bookings: number;
  shows: number;
  closes: number;
  reportedBookings: number;
  excluded: boolean;
}

export interface PerformanceLine extends Omit<DailyPerformanceRow, "reportDate"> {
  contactRate: number | null;
  bookingRate: number | null;
  showRate: number | null;
  closeRate: number | null;
}

export function isShow(outcome: BookingOutcome | null): boolean {
  return outcome === "SHOWED" || outcome === "CLOSED" || outcome === "LOST";
}

export function isClose(outcome: BookingOutcome | null): boolean {
  return outcome === "CLOSED";
}

export function rate(part: number, whole: number): number | null {
  if (whole <= 0) return null;
  return part / whole;
}

export function formatRate(value: number | null): string {
  if (value == null) return "—";
  return `${(value * 100).toFixed(1)}%`;
}

function bump(
  row: {
    dials: number;
    contacts: number;
    bookings: number;
    shows: number;
    closes: number;
    reportedBookings: number;
    callerId: string | null;
    callerName: string;
  },
  patch: Partial<DailyPerformanceRow>,
) {
  row.dials += patch.dials ?? 0;
  row.contacts += patch.contacts ?? 0;
  row.bookings += patch.bookings ?? 0;
  row.shows += patch.shows ?? 0;
  row.closes += patch.closes ?? 0;
  row.reportedBookings += patch.reportedBookings ?? 0;
  if (!row.callerId && patch.callerId) row.callerId = patch.callerId;
  if (patch.callerName && row.callerName === "Unknown") row.callerName = patch.callerName;
}

/** Dials and contacts come only from EOD rows. Bookings, shows, and closes come only from booking rows. */
export function aggregateDaily(
  eods: readonly DailySourceEod[],
  bookings: readonly DailySourceBooking[],
): DailyPerformanceRow[] {
  const rows = new Map<string, DailyPerformanceRow>();
  const ensure = (source: {
    callerKey: string;
    callerId: string | null;
    callerName: string;
    offerKey: string;
    reportDate: string;
    excluded?: boolean;
  }) => {
    const excluded = Boolean(source.excluded);
    const key = `${source.reportDate}|${source.callerKey}|${source.offerKey}|${excluded ? "x" : "ok"}`;
    const existing = rows.get(key);
    if (existing) return existing;
    const created: DailyPerformanceRow = {
      callerKey: source.callerKey,
      callerId: source.callerId,
      callerName: source.callerName,
      offerKey: source.offerKey,
      reportDate: source.reportDate,
      dials: 0,
      contacts: 0,
      bookings: 0,
      shows: 0,
      closes: 0,
      reportedBookings: 0,
      excluded,
    };
    rows.set(key, created);
    return created;
  };

  for (const eod of eods) {
    bump(ensure(eod), {
      dials: eod.dials,
      contacts: eod.contacts,
      reportedBookings: eod.reportedBookings,
      callerId: eod.callerId,
      callerName: eod.callerName,
    });
  }
  for (const booking of bookings) {
    bump(ensure(booking), {
      bookings: 1,
      shows: isShow(booking.outcome) ? 1 : 0,
      closes: isClose(booking.outcome) ? 1 : 0,
      callerId: booking.callerId,
      callerName: booking.callerName,
    });
  }
  return [...rows.values()];
}

export function sumPerformance(rows: readonly DailyPerformanceRow[]): PerformanceLine[] {
  const grouped = new Map<string, PerformanceLine>();
  for (const row of rows) {
    const key = `${row.callerKey}|${row.offerKey}`;
    const existing = grouped.get(key);
    if (!existing) {
      grouped.set(key, {
        ...row,
        contactRate: null,
        bookingRate: null,
        showRate: null,
        closeRate: null,
      });
      continue;
    }
    bump(existing, row);
    if (!existing.callerId && row.callerId) existing.callerId = row.callerId;
  }
  return [...grouped.values()]
    .map((row) => ({
      ...row,
      contactRate: rate(row.contacts, row.dials),
      bookingRate: rate(row.bookings, row.contacts),
      showRate: rate(row.shows, row.bookings),
      closeRate: rate(row.closes, row.shows),
    }))
    .sort((a, b) => a.callerName.localeCompare(b.callerName) || a.offerKey.localeCompare(b.offerKey));
}

export interface LeaderboardEntry {
  callerKey: string;
  callerId: string | null;
  name: string;
  dials: number;
  contacts: number;
  bookings: number;
  shows: number;
  closes: number;
  closeRate: number | null;
}

export type RankMetric = "dials" | "contacts" | "bookings" | "shows" | "closes";

const RANK_TIE_BREAK: Record<RankMetric, readonly RankMetric[]> = {
  closes: ["closes", "shows", "bookings", "dials"],
  bookings: ["bookings", "shows", "closes", "dials"],
  shows: ["shows", "closes", "bookings", "dials"],
  dials: ["dials", "contacts", "bookings", "closes"],
  contacts: ["contacts", "dials", "bookings", "closes"],
};

export function toLeaderboard(rows: readonly PerformanceLine[], rankBy: RankMetric = "closes"): LeaderboardEntry[] {
  const grouped = new Map<string, LeaderboardEntry>();
  for (const row of rows) {
    const existing = grouped.get(row.callerKey);
    if (!existing) {
      grouped.set(row.callerKey, {
        callerKey: row.callerKey,
        callerId: row.callerId,
        name: row.callerName,
        dials: row.dials,
        contacts: row.contacts,
        bookings: row.bookings,
        shows: row.shows,
        closes: row.closes,
        closeRate: null,
      });
      continue;
    }
    existing.dials += row.dials;
    existing.contacts += row.contacts;
    existing.bookings += row.bookings;
    existing.shows += row.shows;
    existing.closes += row.closes;
    if (!existing.callerId && row.callerId) existing.callerId = row.callerId;
  }
  const order = RANK_TIE_BREAK[rankBy];
  return [...grouped.values()]
    .map((entry) => ({ ...entry, closeRate: rate(entry.closes, entry.shows) }))
    .sort((a, b) => {
      for (const metric of order) {
        const delta = b[metric] - a[metric];
        if (delta !== 0) return delta;
      }
      return a.name.localeCompare(b.name);
    });
}

export interface OfferLeaderboard {
  offerKey: string;
  entries: LeaderboardEntry[];
}

/** One ranking per offer. Callers are not summed across offers in these tables. */
export function leaderboardsByOffer(
  rows: readonly PerformanceLine[],
  rankBy: RankMetric = "bookings",
): OfferLeaderboard[] {
  const keys = [...new Set(rows.map((row) => row.offerKey))].sort((a, b) => a.localeCompare(b));
  return keys.map((offerKey) => ({
    offerKey,
    entries: toLeaderboard(
      rows.filter((row) => row.offerKey === offerKey),
      rankBy,
    ),
  }));
}

export interface FloorBoards {
  performance: PerformanceLine[];
  leaderboard: LeaderboardEntry[];
  bookedLeaderboard: LeaderboardEntry[];
  bookedByOffer: OfferLeaderboard[];
}

export function boardsFromLines(performance: readonly PerformanceLine[]): FloorBoards {
  return {
    performance: [...performance],
    leaderboard: toLeaderboard(performance),
    bookedLeaderboard: toLeaderboard(performance, "bookings"),
    bookedByOffer: leaderboardsByOffer(performance, "bookings"),
  };
}

export function totalActivity(rows: readonly PerformanceLine[]) {
  return rows.reduce(
    (sum, row) => ({
      dials: sum.dials + row.dials,
      contacts: sum.contacts + row.contacts,
      bookings: sum.bookings + row.bookings,
      shows: sum.shows + row.shows,
      closes: sum.closes + row.closes,
    }),
    { dials: 0, contacts: 0, bookings: 0, shows: 0, closes: 0 },
  );
}

export type UnmatchedReason = "unreadable-counts" | "missing-prospect" | "unknown-offer" | "unknown-caller" | "ambiguous-day";

export interface UnmatchedLine {
  callerName: string;
  callerKey: string;
  offerKey: string;
  dials: number;
  contacts: number;
  bookings: number;
  reportedBookings: number;
  reason: UnmatchedReason;
}

export function unmatchedReason(row: DailyPerformanceRow): UnmatchedReason | null {
  if (row.callerKey.startsWith("review:")) {
    const empty = row.dials === 0 && row.contacts === 0 && row.bookings === 0 && row.reportedBookings === 0;
    return empty ? "unreadable-counts" : "ambiguous-day";
  }
  if (row.excluded && row.bookings > 0) return "missing-prospect";
  if (row.excluded) return "unreadable-counts";
  if (!offerByKey(row.offerKey)) return "unknown-offer";
  if (!row.callerId) return "unknown-caller";
  return null;
}

/** Credited rows are safe to rank. Unmatched rows stay visible and are not added to anyone. Held rows are real offers outside the pilot. */
export function partitionDaily(rows: readonly DailyPerformanceRow[], allowlist: OfferAllowlist) {
  const credited: DailyPerformanceRow[] = [];
  const unmatched: DailyPerformanceRow[] = [];
  const held: DailyPerformanceRow[] = [];
  for (const row of rows) {
    if (unmatchedReason(row)) unmatched.push(row);
    else if (offerAllowed(row.offerKey, allowlist)) credited.push(row);
    else held.push(row);
  }
  return { credited, unmatched, held };
}

export function summarizeUnmatched(rows: readonly DailyPerformanceRow[]): UnmatchedLine[] {
  const grouped = new Map<string, UnmatchedLine>();
  for (const row of rows) {
    const reason = unmatchedReason(row);
    if (!reason) continue;
    const key = `${row.callerKey}|${row.offerKey}|${reason}`;
    const existing = grouped.get(key);
    if (!existing) {
      grouped.set(key, {
        callerName: row.callerName,
        callerKey: row.callerKey,
        offerKey: row.offerKey,
        dials: row.dials,
        contacts: row.contacts,
        bookings: row.bookings,
        reportedBookings: row.reportedBookings,
        reason,
      });
      continue;
    }
    existing.dials += row.dials;
    existing.contacts += row.contacts;
    existing.bookings += row.bookings;
    existing.reportedBookings += row.reportedBookings;
  }
  return [...grouped.values()].sort((a, b) => b.dials - a.dials || a.callerName.localeCompare(b.callerName));
}

/** Yesterday's reconciled snapshot replaces that date. Every other date stays live. */
export function applyReconciledSnapshot(
  live: readonly DailyPerformanceRow[],
  snapshot: readonly DailyPerformanceRow[],
  yesterday: string,
  hasRun: boolean,
): DailyPerformanceRow[] {
  if (!hasRun) return [...live];
  return [...live.filter((row) => row.reportDate !== yesterday), ...snapshot];
}
