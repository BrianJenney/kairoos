"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getCallerForCurrentUser } from "@/lib/getCallerForCurrentUser";
import { sendEodEmail } from "@/lib/email";
import { eodReportDateFromInstant, parseReportDate } from "@/lib/eodDate";
import { saveEodReport } from "@/lib/saveEodReport";
import { parseRecordingLinks } from "@/lib/parseRecordingLinks";

export async function submitEod(formData: FormData) {
  const caller = await getCallerForCurrentUser();
  if (!caller || caller.role === "CLIENT") throw new Error("Not set up as a caller.");

  const reportDateInput = String(formData.get("reportDate") ?? "");
  const reportDate = parseReportDate(reportDateInput) ?? eodReportDateFromInstant(new Date());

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
  revalidatePath("/client");
}
