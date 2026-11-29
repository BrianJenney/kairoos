export function uniqueTarget(error: unknown): string | null {
  if (typeof error !== "object" || error === null || !("code" in error) || error.code !== "P2002") return null;
  const meta = "meta" in error ? error.meta : null;
  if (typeof meta !== "object" || meta === null || !("target" in meta)) return "";
  const target = meta.target;
  if (Array.isArray(target)) return target.join(" ");
  if (typeof target === "string") return target;
  return "";
}

/** A processed-submission or tally-id collision means the delivery was already stored. A booking identity collision must be retried as an update. */
export function conflictAction(target: string | null): "dedupe" | "retry" | "throw" {
  if (target === null) return "throw";
  const text = target.toLowerCase();
  if (
    text.includes("submissionid") ||
    text.includes("submission_id") ||
    text.includes("eventid") ||
    text.includes("event_id") ||
    text.includes("tallyresponse") ||
    text.includes("tallysubmission")
  ) {
    return "dedupe";
  }
  if (text.includes("prospect")) return "retry";
  return "throw";
}

export interface LegacyEodRef {
  id: string;
  callerKey: string | null;
  offerKey: string | null;
  offerId: string | null;
}

export function pickLegacyEod<T extends LegacyEodRef>(
  rows: readonly T[],
  located: { callerKey: string; offerKey: string; offerId: string | null },
): { row: T | null; ambiguous: boolean } {
  const exact = rows.filter((row) => row.callerKey === located.callerKey && row.offerKey === located.offerKey);
  if (exact.length === 1) return { row: exact[0], ambiguous: false };
  if (exact.length > 1) return { row: null, ambiguous: true };
  if (located.offerId) {
    const byOffer = rows.filter((row) => row.offerId === located.offerId);
    if (byOffer.length === 1) return { row: byOffer[0], ambiguous: false };
    if (byOffer.length > 1) return { row: null, ambiguous: true };
  }
  const blank = rows.filter((row) => !row.callerKey && !row.offerKey && !row.offerId);
  if (blank.length === 1) return { row: blank[0], ambiguous: false };
  if (blank.length > 1) return { row: null, ambiguous: true };
  return { row: null, ambiguous: false };
}
