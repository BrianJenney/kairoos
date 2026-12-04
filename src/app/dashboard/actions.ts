"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getCallerForCurrentUser } from "@/lib/getCallerForCurrentUser";
import { sendEodEmail } from "@/lib/email";
import { saveEodReport } from "@/lib/saveEodReport";
import { parseRecordingLinks } from "@/lib/parseRecordingLinks";
import { outcomeLogDecision, parseOutcome } from "@/lib/outcomes";
import { readMetricsForViewer } from "@/lib/readMetrics";
import { rebuildPerformanceDay } from "@/lib/rebuildPerformance";
import { asMetricsViewer, type MetricsSurface } from "@/lib/viewScope";

export async function submitEod(formData: FormData) {
  const caller = await getCallerForCurrentUser();
  if (!caller || caller.role === "CLIENT") throw new Error("Not set up as a caller.");

  const reportDateInput = String(formData.get("reportDate") ?? "");
  const reportDate = reportDateInput
    ? new Date(`${reportDateInput}T00:00:00`)
    : new Date(new Date().toDateString());

  const dials = Number(formData.get("dials") ?? 0);
  const pickups = Number(formData.get("pickups") ?? 0);
  const sets = Number(formData.get("sets") ?? 0);
  const leads = Number(formData.get("leads") ?? 0);
  const notes = String(formData.get("notes") ?? "").trim() || null;
  const recordingLinks = parseRecordingLinks(formData.get("recordingLinks"));

  const assigned = await prisma.callerOffer.findMany({ where: { callerId: caller.id } });
  const chosen = String(formData.get("offerId") ?? "");
  const offerId = assigned.length === 1 ? assigned[0].offerId : chosen || null;
  if (assigned.length > 0 && !assigned.some((link) => link.offerId === offerId)) {
    throw new Error("Pick which client/offer this report is for.");
  }

  const { clientId } = await saveEodReport(caller.id, offerId, reportDate, {
    dials,
    pickups,
    sets,
    leads,
    notes,
    recordingLinks,
  });

  if (clientId) {
    const clientRecipients = await prisma.caller.findMany({
      where: { role: "CLIENT", clientId },
      select: { email: true },
    });

    await sendEodEmail({
      recipients: clientRecipients.map((recipient) => recipient.email),
      callerName: caller.name,
      reportDate,
      dials,
      pickups,
      sets,
      leads,
      notes,
      recordingLinks,
    });
  }

  revalidatePath("/dashboard");
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function logBookingOutcome(formData: FormData) {
  const caller = await getCallerForCurrentUser();
  const bookingId = String(formData.get("bookingId") ?? "");
  const outcome = parseOutcome(String(formData.get("outcome") ?? ""));
  if (!bookingId || !outcome) throw new Error("Choose an outcome.");

  const booking = caller ? await prisma.booking.findUnique({ where: { id: bookingId } }) : null;
  if (outcomeLogDecision(caller, booking) !== "allowed") throw new Error("Not allowed to log an outcome.");
  if (!booking || !caller) throw new Error("Not allowed to log an outcome.");

  await prisma.booking.update({
    where: { id: booking.id },
    data: {
      outcome,
      outcomeLoggedAt: new Date(),
      outcomeLoggedById: caller.id,
    },
  });
  await rebuildPerformanceDay(booking.reportDate);
  revalidatePath("/dashboard");
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function readMetrics(
  surface: MetricsSurface,
  clientId?: string | null,
  offerKey?: string | null,
) {
  const caller = await getCallerForCurrentUser();
  return readMetricsForViewer(caller ? asMetricsViewer(caller.role, caller.clientId) : null, {
    surface,
    clientId: clientId ?? null,
    offerKey: offerKey ?? null,
  });
}
