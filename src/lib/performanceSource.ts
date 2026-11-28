import { canonicalizeOfferName } from "@/lib/offers";
import { dateFromIso, isoFromDate } from "@/lib/ljubljanaTime";
import type { BookingOutcome, DailyPerformanceRow, DailySourceBooking, DailySourceEod } from "@/lib/metrics";
import { aliasEmail } from "@/lib/roster";

export interface EodRecord {
  callerKey: string | null;
  callerId: string | null;
  submitterEmail: string | null;
  submitterName: string | null;
  offerKey: string | null;
  reportDate: Date;
  dials: number;
  pickups: number;
  sets: number;
  reportedBookings: number;
  caller: { name: string; email: string; rosterEmail: string | null } | null;
  offer: { name: string } | null;
  client: { name: string } | null;
}

export interface BookingRecord {
  setterId: string | null;
  setterEmail: string | null;
  setterName: string | null;
  callerKey: string;
  offerKey: string;
  reportDate: Date;
  outcome: BookingOutcome | null;
  setter: { name: string } | null;
}

export function dayBounds(reportDate: Date): { start: Date; end: Date; iso: string } {
  const iso = isoFromDate(reportDate);
  const start = dateFromIso(iso);
  const end = dateFromIso(iso);
  end.setUTCDate(end.getUTCDate() + 1);
  return { start, end, iso };
}

export function eodToSource(row: EodRecord): DailySourceEod | null {
  const offerKey =
    row.offerKey ??
    canonicalizeOfferName(row.offer?.name)?.key ??
    canonicalizeOfferName(row.client?.name)?.key ??
    null;
  if (!offerKey) return null;
  const callerKey =
    row.callerKey ??
    aliasEmail(row.submitterEmail) ??
    aliasEmail(row.caller?.rosterEmail) ??
    aliasEmail(row.caller?.email) ??
    row.callerId ??
    "unknown";
  return {
    callerKey,
    callerId: row.callerId,
    callerName: row.caller?.name ?? row.submitterName ?? callerKey,
    offerKey,
    reportDate: isoFromDate(row.reportDate),
    dials: row.dials,
    contacts: row.pickups,
    reportedBookings: row.reportedBookings > 0 ? row.reportedBookings : row.sets,
  };
}

export function bookingToSource(row: BookingRecord): DailySourceBooking {
  return {
    callerKey: row.callerKey,
    callerId: row.setterId,
    callerName: row.setter?.name ?? row.setterName ?? row.setterEmail ?? row.callerKey,
    offerKey: row.offerKey,
    reportDate: isoFromDate(row.reportDate),
    outcome: row.outcome,
  };
}

export function snapshotToDaily(row: {
  callerKey: string;
  callerId: string | null;
  callerName: string;
  offerKey: string;
  reportDate: Date;
  dials: number;
  contacts: number;
  bookings: number;
  shows: number;
  closes: number;
  reportedBookings: number;
}): DailyPerformanceRow {
  return {
    callerKey: row.callerKey,
    callerId: row.callerId,
    callerName: row.callerName,
    offerKey: row.offerKey,
    reportDate: isoFromDate(row.reportDate),
    dials: row.dials,
    contacts: row.contacts,
    bookings: row.bookings,
    shows: row.shows,
    closes: row.closes,
    reportedBookings: row.reportedBookings,
  };
}
