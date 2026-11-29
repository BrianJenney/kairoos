import { prisma } from "@/lib/prisma";
import { canonicalizeOfferName, offerByKey } from "@/lib/offers";
import { dateFromIso } from "@/lib/ljubljanaTime";
import { rebuildPerformanceDay } from "@/lib/rebuildPerformance";
import type { DirectoryEntry } from "@/lib/roster";
import { applyParsed, emptyFold, locateBooking, locateEod, type FoldState } from "@/lib/tallyFold";
import { parseTallyPayload, recordedIds, type ParsedSubmission } from "@/lib/tallyParse";
import { dayBounds } from "@/lib/performanceSource";
import { conflictAction, pickLegacyEod, uniqueTarget } from "@/lib/uniqueViolation";

export type IngestResponse =
  | { httpStatus: 400; error: string }
  | { httpStatus: 200; deduped: true }
  | { httpStatus: 201; deduped: false; kind: string };

async function rememberProcessed(parsed: ParsedSubmission) {
  try {
    await prisma.processedTallySubmission.create({
      data: {
        submissionId: parsed.submissionId,
        formId: parsed.formId,
        eventId: parsed.eventId,
        kind: parsed.kind,
      },
    });
  } catch (error) {
    if (conflictAction(uniqueTarget(error)) === "dedupe") return;
    throw error;
  }
}

async function loadDirectory(): Promise<DirectoryEntry[]> {
  return prisma.caller.findMany({
    select: { id: true, name: true, email: true, rosterEmail: true, rosterStatus: true },
  });
}

async function linkOffer(offerKey: string): Promise<{ offerId: string | null; clientId: string | null }> {
  if (!offerByKey(offerKey)) return { offerId: null, clientId: null };
  const offers = await prisma.offer.findMany({ include: { client: true } });
  const match = offers.find(
    (offer) =>
      canonicalizeOfferName(offer.name)?.key === offerKey ||
      canonicalizeOfferName(offer.client.name)?.key === offerKey,
  );
  return { offerId: match?.id ?? null, clientId: match?.clientId ?? null };
}

async function seedExisting(state: FoldState, parsed: ParsedSubmission, directory: DirectoryEntry[]) {
  if (parsed.kind === "eod") {
    const located = locateEod(parsed, directory);
    if (!located || located.review) return { ambiguous: false };
    const { start, end } = dayBounds(dateFromIso(parsed.reportDate));
    const link = await linkOffer(located.offerKey);
    const candidates = await prisma.eodSubmission.findMany({
      where: {
        reportDate: { gte: start, lt: end },
        OR: [
          { callerKey: located.callerKey, offerKey: located.offerKey },
          ...(located.callerId ? [{ callerId: located.callerId }] : []),
        ],
      },
      select: {
        id: true,
        callerKey: true,
        offerKey: true,
        offerId: true,
        callerId: true,
        tallyResponseId: true,
        dials: true,
        pickups: true,
        reportedBookings: true,
        submitterEmail: true,
        submitterName: true,
      },
    });
    const choice = pickLegacyEod(candidates, { ...located, offerId: link.offerId });
    const existing = choice.row;
    if (existing) {
      state.eods.set(located.key, {
        dbId: existing.id,
        submissionId: existing.tallyResponseId ?? parsed.submissionId,
        callerId: existing.callerId,
        callerName: located.callerName,
        callerKey: existing.callerKey ?? located.callerKey,
        offerKey: existing.offerKey ?? located.offerKey,
        offerName: located.offerName,
        reportDate: parsed.reportDate,
        dials: existing.dials,
        contacts: existing.pickups,
        reportedBookings: existing.reportedBookings,
        submitterEmail: existing.submitterEmail,
        submitterName: existing.submitterName,
        countsExcluded: false,
      });
    }
    return { ambiguous: choice.ambiguous };
  }
  if (parsed.kind === "handoff") {
    const located = locateBooking(parsed, directory);
    if (!located || located.countExcluded) return { ambiguous: false };
    const existing = await prisma.booking.findUnique({
      where: { offerKey_prospectEmail: { offerKey: located.offerKey, prospectEmail: located.prospectEmail } },
    });
    if (existing) {
      state.bookings.set(located.key, {
        dbId: existing.id,
        submissionId: existing.tallySubmissionId,
        callerId: existing.setterId,
        callerName: located.callerName,
        callerKey: existing.callerKey,
        offerKey: existing.offerKey,
        offerName: located.offerName,
        reportDate: existing.reportDate.toISOString().slice(0, 10),
        prospectEmail: existing.prospectEmail,
        prospectName: existing.prospectName,
        appointmentText: existing.appointmentText,
        closerEmail: existing.closerEmail,
        closerName: existing.closerName,
        setterEmail: existing.setterEmail,
        setterName: existing.setterName,
        outcome: existing.outcome,
        countExcluded: existing.prospectEmail.startsWith("missing:"),
      });
    }
  }
  return { ambiguous: false };
}

export async function ingestTallyPayload(payload: unknown, now = new Date()): Promise<IngestResponse> {
  const parsed = parseTallyPayload(payload, now);
  if (!parsed.ok) return { httpStatus: 400, error: parsed.error };

  const ids = recordedIds(parsed.submissionId, parsed.eventId);
  const [seenProcessed, seenEod, seenBooking] = await Promise.all([
    prisma.processedTallySubmission.findFirst({
      where: { OR: [{ submissionId: { in: ids } }, { eventId: { in: ids } }] },
      select: { submissionId: true },
    }),
    prisma.eodSubmission.findFirst({ where: { tallyResponseId: { in: ids } }, select: { id: true } }),
    prisma.booking.findFirst({ where: { tallySubmissionId: { in: ids } }, select: { id: true } }),
  ]);
  if (seenProcessed || seenEod || seenBooking) {
    await rememberProcessed(parsed);
    return { httpStatus: 200, deduped: true };
  }

  const directory = await loadDirectory();

  for (let attempt = 0; attempt < 2; attempt++) {
    const state = emptyFold();
    const seeded = await seedExisting(state, parsed, directory);
    let result = applyParsed(state, parsed, directory);
    if (result.status === "duplicate") return { httpStatus: 200, deduped: true };
    if (seeded.ambiguous && result.status === "eod") {
      const row = state.eods.get(result.key);
      if (row) {
        state.eods.delete(result.key);
        const reviewKey = `review:${parsed.submissionId}`;
        state.eods.set(reviewKey, { ...row, dbId: null, callerId: null, callerKey: reviewKey });
        result = { status: "eod", key: reviewKey };
      }
    }

    const writing =
      result.status === "eod" ? state.eods.get(result.key) : result.status === "booking" ? state.bookings.get(result.key) : null;
    const review = Boolean(writing && "callerKey" in writing && writing.callerKey.startsWith("review:"));
    const link = writing && !review ? await linkOffer(writing.offerKey) : { offerId: null, clientId: null };

    try {
      await prisma.$transaction(async (tx) => {
        await tx.processedTallySubmission.create({
          data: {
            submissionId: parsed.submissionId,
            formId: parsed.formId,
            eventId: parsed.eventId,
            kind: parsed.kind,
          },
        });
        if (result.status === "eod") {
          const row = state.eods.get(result.key);
          if (!row) return;
          const data = {
            callerId: review ? null : row.callerId,
            clientId: review ? null : link.clientId,
            offerId: review ? null : link.offerId,
            offerKey: row.offerKey,
            callerKey: row.callerKey,
            submitterEmail: row.submitterEmail,
            submitterName: row.submitterName,
            reportDate: dateFromIso(row.reportDate),
            dials: row.dials,
            pickups: row.contacts,
            sets: 0,
            reportedBookings: row.reportedBookings,
            countsExcluded: row.countsExcluded,
            leads: 0,
            tallyResponseId: parsed.submissionId,
          };
          if (row.dbId) await tx.eodSubmission.update({ where: { id: row.dbId }, data });
          else await tx.eodSubmission.create({ data });
        }
        if (result.status === "booking") {
          const row = state.bookings.get(result.key);
          if (!row) return;
          const data = {
            tallySubmissionId: row.submissionId,
            formId: parsed.formId,
            setterId: row.callerId,
            setterEmail: row.setterEmail,
            setterName: row.setterName,
            callerKey: row.callerKey,
            offerId: link.offerId,
            clientId: link.clientId,
            offerKey: row.offerKey,
            prospectEmail: row.prospectEmail,
            prospectName: row.prospectName,
            appointmentText: row.appointmentText,
            closerEmail: row.closerEmail,
            closerName: row.closerName,
            submittedAt: parsed.submittedAt,
            reportDate: dateFromIso(row.reportDate),
          };
          if (row.dbId) await tx.booking.update({ where: { id: row.dbId }, data });
          else await tx.booking.create({ data });
        }
      });
      if (result.status === "eod" || result.status === "booking") {
        const row = result.status === "eod" ? state.eods.get(result.key) : state.bookings.get(result.key);
        if (row) await rebuildPerformanceDay(dateFromIso(row.reportDate));
      }
      return { httpStatus: 201, deduped: false, kind: parsed.kind };
    } catch (error) {
      const action = conflictAction(uniqueTarget(error));
      if (action === "dedupe") return { httpStatus: 200, deduped: true };
      if (action === "retry" && attempt === 0) continue;
      throw error;
    }
  }
  throw new Error("Tally ingest did not settle");
}
