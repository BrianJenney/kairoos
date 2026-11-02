import { prisma } from "@/lib/prisma";

interface EodData {
  dials: number;
  pickups: number;
  sets: number;
  leads: number;
  notes: string | null;
  recordingLinks: string[];
}

// One report per caller, day and offer. Done by hand because Prisma's upsert can't match a null offerId.
export async function saveEodReport(
  callerId: string,
  offerId: string | null,
  reportDate: Date,
  data: EodData,
) {
  const offer = offerId ? await prisma.offer.findUnique({ where: { id: offerId } }) : null;
  const where = { callerId, reportDate, offerId: offer?.id ?? null };
  const existing = await prisma.eodSubmission.findFirst({ where });

  if (existing) {
    await prisma.eodSubmission.update({ where: { id: existing.id }, data });
  } else {
    await prisma.eodSubmission.create({
      data: { ...where, clientId: offer?.clientId ?? null, ...data },
    });
  }
  return { clientId: offer?.clientId ?? null };
}
