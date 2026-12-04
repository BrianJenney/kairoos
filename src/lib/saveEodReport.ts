import { prisma } from "@/lib/prisma";
import { canonicalizeOfferName } from "@/lib/offers";
import { rebuildPerformanceDay } from "@/lib/rebuildPerformance";
import { aliasEmail } from "@/lib/roster";

interface EodData {
  dials: number;
  pickups: number;
  sets: number;
  leads: number;
  notes: string | null;
  recordingLinks: string[];
}

// One report per caller, day and offer. Done by hand because Prisma's upsert can't match a null offerId.
// `sets` is the self-reported booking count. Official bookings come from handoff forms.
export async function saveEodReport(
  callerId: string,
  offerId: string | null,
  reportDate: Date,
  data: EodData,
) {
  const [offer, caller] = await Promise.all([
    offerId
      ? prisma.offer.findUnique({ where: { id: offerId }, include: { client: true } })
      : Promise.resolve(null),
    prisma.caller.findUnique({
      where: { id: callerId },
      select: { email: true, name: true, rosterEmail: true },
    }),
  ]);
  const offerKey =
    canonicalizeOfferName(offer?.name)?.key ?? canonicalizeOfferName(offer?.client.name)?.key ?? null;
  const callerKey = aliasEmail(caller?.rosterEmail) ?? aliasEmail(caller?.email) ?? callerId;
  const stored = {
    ...data,
    reportedBookings: data.sets,
    offerKey,
    callerKey,
    submitterEmail: aliasEmail(caller?.email),
    submitterName: caller?.name ?? null,
  };
  const where = { callerId, reportDate, offerId: offer?.id ?? null };
  const existing = await prisma.eodSubmission.findFirst({ where });

  if (existing) {
    await prisma.eodSubmission.update({ where: { id: existing.id }, data: stored });
  } else {
    await prisma.eodSubmission.create({
      data: { ...where, clientId: offer?.clientId ?? null, ...stored },
    });
  }
  await rebuildPerformanceDay(reportDate);
  return { clientId: offer?.clientId ?? null };
}
