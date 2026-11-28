import { prisma } from "@/lib/prisma";
import { canonicalizeOfferName, offerByKey } from "@/lib/offers";
import { dateFromIso } from "@/lib/ljubljanaTime";
import { rebuildPerformanceDay } from "@/lib/rebuildPerformance";
import type { DirectoryEntry } from "@/lib/roster";
import { applyParsed, emptyFold, locateBooking, locateEod } from "@/lib/tallyFold";
import { parseTallyPayload } from "@/lib/tallyParse";
import { dayBounds } from "@/lib/performanceSource";

export type IngestResponse =
  | { httpStatus: 400; error: string }
  | { httpStatus: 200; deduped: true }
  | { httpStatus: 201; deduped: false; kind: string };

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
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

export async function ingestTallyPayload(payload: unknown, now = new Date()): Promise<IngestResponse> {
  const parsed = parseTallyPayload(payload, now);
  if (!parsed.ok) return { httpStatus: 400, error: parsed.error };

  const already = await prisma.processedTallySubmission.findUnique({
    where: { submissionId: parsed.submissionId },
  });
  if (already) return { httpStatus: 200, deduped: true };

  const directory = await loadDirectory();
  const state = emptyFold();
  if (parsed.kind === "eod") {
    const located = locateEod(parsed, directory);
    if (located) {
      const { start, end } = dayBounds(dateFromIso(parsed.reportDate));
      const link = await linkOffer(located.offerKey);
      const existing = await prisma.eodSubmission.findFirst({
        where: {
          reportDate: { gte: start, lt: end },
          OR: [
            { callerKey: located.callerKey, offerKey: located.offerKey },
            ...(located.callerId && link.offerId
              ? [{ callerId: located.callerId, offerId: link.offerId }]
              : []),
          ],
        },
      });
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
        });
      }
    }
  } else if (parsed.kind === "handoff") {
    const located = locateBooking(parsed, directory);
    if (located) {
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
        });
      }
    }
  }

  const result = applyParsed(state, parsed, directory);
  if (result.status === "duplicate") return { httpStatus: 200, deduped: true };

  const writing = result.status === "eod" ? state.eods.get(result.key) : result.status === "booking" ? state.bookings.get(result.key) : null;
  const link = writing ? await linkOffer(writing.offerKey) : { offerId: null, clientId: null };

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
          callerId: row.callerId,
          clientId: link.clientId,
          offerId: link.offerId,
          offerKey: row.offerKey,
          callerKey: row.callerKey,
          submitterEmail: row.submitterEmail,
          submitterName: row.submitterName,
          reportDate: dateFromIso(row.reportDate),
          dials: row.dials,
          pickups: row.contacts,
          sets: 0,
          reportedBookings: row.reportedBookings,
          leads: 0,
          tallyResponseId: parsed.submissionId,
        };
        if (row.dbId) {
          await tx.eodSubmission.update({ where: { id: row.dbId }, data });
        } else {
          await tx.eodSubmission.create({ data });
        }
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
        if (row.dbId) {
          await tx.booking.update({ where: { id: row.dbId }, data });
        } else {
          await tx.booking.create({ data });
        }
      }
    });
  } catch (error) {
    if (isUniqueViolation(error)) return { httpStatus: 200, deduped: true };
    throw error;
  }

  if (result.status === "eod" || result.status === "booking") {
    const row = result.status === "eod" ? state.eods.get(result.key) : state.bookings.get(result.key);
    if (row) await rebuildPerformanceDay(dateFromIso(row.reportDate));
  }
  return { httpStatus: 201, deduped: false, kind: parsed.kind };
}
