import { prisma } from "@/lib/prisma";

interface EodData {
  dials: number;
  pickups: number;
  sets: number;
  leads: number;
  notes?: string | null;
  recordingLinks?: string[];
  observations?: string | null;
  problems?: string | null;
  wins?: string | null;
  objections?: string | null;
}

interface SaveEodOptions {
  clientId?: string | null;
  tallyResponseId?: string | null;
}

function narrativeFields(data: EodData) {
  return {
    ...(data.notes !== undefined ? { notes: data.notes } : {}),
    ...(data.recordingLinks !== undefined ? { recordingLinks: data.recordingLinks } : {}),
    ...(data.observations !== undefined ? { observations: data.observations } : {}),
    ...(data.problems !== undefined ? { problems: data.problems } : {}),
    ...(data.wins !== undefined ? { wins: data.wins } : {}),
    ...(data.objections !== undefined ? { objections: data.objections } : {}),
  };
}

// One report per caller, day, and offer. Prisma's upsert cannot match a null offerId.
export async function saveEodReport(
  callerId: string,
  offerId: string | null,
  reportDate: Date,
  data: EodData,
  options?: SaveEodOptions,
) {
  const offer = offerId ? await prisma.offer.findUnique({ where: { id: offerId } }) : null;
  const resolvedOfferId = offer?.id ?? null;
  const tallyResponseId = options?.tallyResponseId || null;

  const byTally = tallyResponseId
    ? await prisma.eodSubmission.findUnique({ where: { tallyResponseId } })
    : null;
  let existing =
    (await prisma.eodSubmission.findFirst({
      where: { callerId, reportDate, offerId: resolvedOfferId },
    })) ?? byTally;

  if (!existing && resolvedOfferId) {
    existing = await prisma.eodSubmission.findFirst({
      where: {
        callerId,
        reportDate,
        offerId: null,
        OR: [{ clientId: null }, ...(options?.clientId ? [{ clientId: options.clientId }] : [])],
      },
    });
  }

  const clientId = offer?.clientId ?? options?.clientId ?? existing?.clientId ?? null;
  const counts = {
    dials: data.dials,
    pickups: data.pickups,
    sets: data.sets,
    leads: data.leads,
  };
  const canClaimTallyId = !tallyResponseId || !byTally || byTally.id === existing?.id;

  if (existing) {
    const updated = await prisma.eodSubmission.update({
      where: { id: existing.id },
      data: {
        ...counts,
        ...narrativeFields(data),
        callerId,
        offerId: resolvedOfferId,
        clientId,
        reportDate,
        ...(canClaimTallyId && tallyResponseId ? { tallyResponseId } : {}),
      },
    });
    return { id: updated.id, clientId: updated.clientId };
  }

  const created = await prisma.eodSubmission.create({
    data: {
      callerId,
      offerId: resolvedOfferId,
      clientId,
      reportDate,
      ...counts,
      notes: data.notes ?? null,
      recordingLinks: data.recordingLinks ?? [],
      observations: data.observations ?? null,
      problems: data.problems ?? null,
      wins: data.wins ?? null,
      objections: data.objections ?? null,
      tallyResponseId: canClaimTallyId ? tallyResponseId : null,
    },
  });
  return { id: created.id, clientId: created.clientId };
}
