import { canonicalizeOfferName, offerFromClientEmail } from "@/lib/offers";
import type { BookingOutcome } from "@/lib/metrics";
import { normalizeEmail, resolveIdentity, type DirectoryEntry } from "@/lib/roster";
import type { ParsedSubmission } from "@/lib/tallyParse";

export interface FoldEod {
  dbId: string | null;
  submissionId: string;
  callerId: string | null;
  callerName: string;
  callerKey: string;
  offerKey: string;
  offerName: string;
  reportDate: string;
  dials: number;
  contacts: number;
  reportedBookings: number;
  submitterEmail: string | null;
  submitterName: string | null;
  countsExcluded: boolean;
}

export interface FoldBooking {
  dbId: string | null;
  submissionId: string;
  callerId: string | null;
  callerName: string;
  callerKey: string;
  offerKey: string;
  offerName: string;
  reportDate: string;
  prospectEmail: string;
  prospectName: string | null;
  appointmentText: string | null;
  closerEmail: string | null;
  closerName: string | null;
  setterEmail: string | null;
  setterName: string | null;
  outcome: BookingOutcome | null;
  /** No usable prospect email, so this cannot be matched to a later reschedule and is not a counted booking. */
  countExcluded: boolean;
}

export interface FoldState {
  processed: Set<string>;
  eods: Map<string, FoldEod>;
  bookings: Map<string, FoldBooking>;
}

export type FoldResult =
  | { status: "duplicate" }
  | { status: "ignored" }
  | { status: "eod"; key: string }
  | { status: "booking"; key: string };

export function emptyFold(): FoldState {
  return { processed: new Set(), eods: new Map(), bookings: new Map() };
}

export function eodKey(callerKey: string, reportDate: string, offerKey: string): string {
  return `${callerKey}|${reportDate}|${offerKey}`;
}

export function bookingKey(offerKey: string, prospectEmail: string): string {
  return `${offerKey}|${prospectEmail}`;
}

export function applyParsed(
  state: FoldState,
  parsed: ParsedSubmission,
  directory: readonly DirectoryEntry[],
): FoldResult {
  if (state.processed.has(parsed.submissionId)) return { status: "duplicate" };
  state.processed.add(parsed.submissionId);
  if (parsed.kind === "ignored" || (parsed.kind === "eod" && !parsed.eod) || (parsed.kind === "handoff" && !parsed.handoff)) {
    return { status: "ignored" };
  }
  if (parsed.kind === "eod" && parsed.eod) {
    const key = putEod(state, parsed, directory);
    return { status: "eod", key };
  }
  const key = putBooking(state, parsed, directory);
  return { status: "booking", key };
}

export function locateEod(parsed: ParsedSubmission, directory: readonly DirectoryEntry[]) {
  const eod = parsed.eod;
  if (!eod) return null;
  const offer = canonicalizeOfferName(eod.company);
  const offerKey = offer?.key ?? "unassigned";
  const identity = resolveIdentity({ email: eod.email, name: eod.name }, directory);
  const callerKey =
    !eod.countsValid
      ? `review:${parsed.submissionId}`
      : identity.callerId
        ? identity.callerKey
        : identity.callerKey === "unknown"
          ? `unknown:${parsed.submissionId}`
          : identity.callerKey;
  return {
    key: eod.countsValid ? eodKey(callerKey, parsed.reportDate, offerKey) : callerKey,
    offerKey,
    offerName: offer?.canonical ?? eod.company ?? "Unassigned",
    callerId: eod.countsValid ? identity.callerId : null,
    callerName: identity.callerName,
    callerKey,
    review: !eod.countsValid,
  };
}

export function locateBooking(parsed: ParsedSubmission, directory: readonly DirectoryEntry[]) {
  const handoff = parsed.handoff;
  if (!handoff) return null;
  const offer = handoff.impliedOffer
    ? canonicalizeOfferName(handoff.impliedOffer)
    : offerFromClientEmail(handoff.clientEmail);
  const offerKey = offer?.key ?? `unmatched:${normalizeEmail(handoff.clientEmail) ?? "unknown"}`;
  const prospectEmail = normalizeEmail(handoff.prospectEmail) ?? `missing:${parsed.submissionId}`;
  const identity = resolveIdentity({ email: handoff.setterEmail, name: handoff.setterName }, directory);
  return {
    key: bookingKey(offerKey, prospectEmail),
    offerKey,
    offerName: offer?.canonical ?? "Unmatched",
    prospectEmail,
    countExcluded: prospectEmail.startsWith("missing:"),
    ...identity,
  };
}

function putEod(state: FoldState, parsed: ParsedSubmission, directory: readonly DirectoryEntry[]): string {
  const located = locateEod(parsed, directory)!;
  const eod = parsed.eod!;
  const previous = state.eods.get(located.key);
  state.eods.set(located.key, {
    dbId: previous?.dbId ?? null,
    submissionId: parsed.submissionId,
    callerId: located.callerId,
    callerName: located.callerName,
    callerKey: located.callerKey,
    offerKey: located.offerKey,
    offerName: located.offerName,
    reportDate: parsed.reportDate,
    dials: eod.countsValid ? eod.dials : 0,
    contacts: eod.countsValid ? eod.contacts : 0,
    reportedBookings: eod.countsValid ? eod.reportedBookings : 0,
    submitterEmail: normalizeEmail(eod.email),
    submitterName: eod.name,
    countsExcluded: !eod.countsValid,
  });
  return located.key;
}

function putBooking(state: FoldState, parsed: ParsedSubmission, directory: readonly DirectoryEntry[]): string {
  const located = locateBooking(parsed, directory)!;
  const handoff = parsed.handoff!;
  const previous = state.bookings.get(located.key);
  state.bookings.set(located.key, {
    dbId: previous?.dbId ?? null,
    submissionId: parsed.submissionId,
    callerId: located.callerId,
    callerName: located.callerName,
    callerKey: located.callerKey,
    offerKey: located.offerKey,
    offerName: located.offerName,
    // The set stays on the day it was first booked. A reschedule updates the appointment only.
    reportDate: previous?.reportDate ?? parsed.reportDate,
    prospectEmail: located.prospectEmail,
    prospectName: handoff.prospectName ?? previous?.prospectName ?? null,
    appointmentText: handoff.appointmentText ?? previous?.appointmentText ?? null,
    closerEmail: normalizeEmail(handoff.closerEmail) ?? previous?.closerEmail ?? null,
    closerName: handoff.closerName ?? previous?.closerName ?? null,
    setterEmail: normalizeEmail(handoff.setterEmail) ?? previous?.setterEmail ?? null,
    setterName: handoff.setterName ?? previous?.setterName ?? null,
    outcome: previous?.outcome ?? null,
    countExcluded: located.countExcluded,
  });
  return located.key;
}

export function setOutcome(state: FoldState, key: string, outcome: BookingOutcome): void {
  const booking = state.bookings.get(key);
  if (!booking) throw new Error(`No booking for ${key}`);
  booking.outcome = outcome;
}
