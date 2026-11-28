"use server";

import { revalidatePath } from "next/cache";
import { clerkClient } from "@clerk/nextjs/server";
import { prisma } from "@/lib/prisma";
import { requireAdminCaller } from "@/lib/requireAdminCaller";
import { saveEodReport } from "@/lib/saveEodReport";
import { parseRecordingLinks } from "@/lib/parseRecordingLinks";
import { rebuildPerformanceDay } from "@/lib/rebuildPerformance";
import { normalizeEmail, rosterActivity } from "@/lib/roster";

export async function createCaller(formData: FormData) {
  await requireAdminCaller();

  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const dialTargetMinimum = Number(formData.get("dialTargetMinimum") ?? 0);
  const dialTargetGoal = Number(formData.get("dialTargetGoal") ?? 0);
  const payoutStructureId = String(formData.get("payoutStructureId") ?? "");

  if (!name || !email) return;

  await prisma.caller.create({
    data: {
      name,
      email,
      dialTargetMinimum,
      dialTargetGoal,
      clerkUserId: `pending:${email}`,
      payoutStructureId: payoutStructureId || null,
    },
  });

  revalidatePath("/admin");
}

export async function updateCaller(formData: FormData) {
  await requireAdminCaller();

  const callerId = String(formData.get("callerId") ?? "");
  const dialTargetMinimum = Number(formData.get("dialTargetMinimum") ?? 0);
  const dialTargetGoal = Number(formData.get("dialTargetGoal") ?? 0);
  const payoutStructureId = String(formData.get("payoutStructureId") ?? "");
  const role = String(formData.get("role") ?? "CALLER") as "CALLER" | "ADMIN" | "CLIENT" | "CLOSER";
  const offerIds = formData.getAll("offerIds").map(String);
  const clientId = String(formData.get("clientId") ?? "") || null;
  const rosterEmail = normalizeEmail(String(formData.get("rosterEmail") ?? ""));
  const rosterStatusRaw = String(formData.get("rosterStatus") ?? "").trim();
  const rosterStatus = rosterStatusRaw ? rosterActivity(rosterStatusRaw) : null;

  if (!callerId) return;

  // CLIENT users belong to one client; everyone else is assigned to offers (each implies its client)
  await prisma.$transaction([
    prisma.caller.update({
      where: { id: callerId },
      data: {
        dialTargetMinimum,
        dialTargetGoal,
        role,
        payoutStructureId: payoutStructureId || null,
        clientId: role === "CLIENT" ? clientId : null,
        rosterEmail,
        rosterStatus,
      },
    }),
    prisma.callerOffer.deleteMany({ where: { callerId } }),
    prisma.callerOffer.createMany({
      data: role === "CLIENT" ? [] : offerIds.map((offerId) => ({ callerId, offerId })),
    }),
  ]);

  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function deleteCaller(formData: FormData) {
  await requireAdminCaller();

  const callerId = String(formData.get("callerId") ?? "");
  if (!callerId) return;

  const target = await prisma.caller.findUnique({ where: { id: callerId } });
  if (target?.role === "ADMIN" && (await prisma.caller.count({ where: { role: "ADMIN" } })) <= 1) {
    throw new Error("Can't remove the last admin.");
  }

  await prisma.caller.delete({ where: { id: callerId } });

  revalidatePath("/admin");
}

export async function createEodSubmissionAdmin(formData: FormData) {
  await requireAdminCaller();

  const callerId = String(formData.get("callerId") ?? "");
  if (!callerId) return;

  const reportDateInput = String(formData.get("reportDate") ?? "");
  const dials = Number(formData.get("dials") ?? 0);
  const pickups = Number(formData.get("pickups") ?? 0);
  const sets = Number(formData.get("sets") ?? 0);
  const leads = Number(formData.get("leads") ?? 0);
  const notes = String(formData.get("notes") ?? "").trim() || null;
  const recordingLinks = parseRecordingLinks(formData.get("recordingLinks"));
  const reportDate = new Date(`${reportDateInput}T00:00:00`);

  // blank offer = the caller's only assigned offer, if they have exactly one
  let offerId = String(formData.get("offerId") ?? "") || null;
  if (!offerId) {
    const links = await prisma.callerOffer.findMany({ where: { callerId } });
    if (links.length === 1) offerId = links[0].offerId;
  }

  await saveEodReport(callerId, offerId, reportDate, {
    dials,
    pickups,
    sets,
    leads,
    notes,
    recordingLinks,
  });

  revalidatePath("/admin/submissions");
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function updateEodSubmission(formData: FormData) {
  await requireAdminCaller();

  const submissionId = String(formData.get("submissionId") ?? "");
  const callerId = String(formData.get("callerId") ?? "");
  if (!submissionId) return;

  const reportDateInput = String(formData.get("reportDate") ?? "");
  const dials = Number(formData.get("dials") ?? 0);
  const pickups = Number(formData.get("pickups") ?? 0);
  const sets = Number(formData.get("sets") ?? 0);
  const leads = Number(formData.get("leads") ?? 0);
  const notes = String(formData.get("notes") ?? "").trim() || null;
  const recordingLinks = parseRecordingLinks(formData.get("recordingLinks"));
  const existing = await prisma.eodSubmission.findUnique({ where: { id: submissionId } });
  if (!existing) return;
  const reportDate = new Date(`${reportDateInput}T00:00:00`);

  await prisma.eodSubmission.update({
    where: { id: submissionId },
    data: {
      reportDate,
      dials,
      pickups,
      sets,
      reportedBookings: sets,
      leads,
      notes,
      recordingLinks,
    },
  });
  await rebuildPerformanceDay(existing.reportDate);
  if (existing.reportDate.getTime() !== reportDate.getTime()) {
    await rebuildPerformanceDay(reportDate);
  }

  revalidatePath(`/admin/callers/${callerId}`);
  revalidatePath("/admin/submissions");
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function deleteEodSubmission(formData: FormData) {
  await requireAdminCaller();

  const submissionId = String(formData.get("submissionId") ?? "");
  const callerId = String(formData.get("callerId") ?? "");
  if (!submissionId) return;

  const existing = await prisma.eodSubmission.findUnique({ where: { id: submissionId } });
  if (!existing) return;
  await prisma.eodSubmission.delete({ where: { id: submissionId } });
  await rebuildPerformanceDay(existing.reportDate);

  revalidatePath(`/admin/callers/${callerId}`);
  revalidatePath("/admin/submissions");
  revalidatePath("/admin");
  revalidatePath("/dashboard");
  revalidatePath("/client");
}

export async function createClient(formData: FormData) {
  await requireAdminCaller();

  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;

  await prisma.client.create({ data: { name } });

  revalidatePath("/admin");
}

export async function createOffer(formData: FormData) {
  await requireAdminCaller();

  const name = String(formData.get("name") ?? "").trim();
  const clientId = String(formData.get("clientId") ?? "");
  if (!name || !clientId) return;

  await prisma.offer.create({ data: { name, clientId } });

  revalidatePath("/admin");
}

export async function updateOffer(formData: FormData) {
  await requireAdminCaller();

  const offerId = String(formData.get("offerId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!offerId || !name) return;

  await prisma.offer.update({ where: { id: offerId }, data: { name } });

  revalidatePath("/admin");
  revalidatePath("/admin/attribution");
}

// Detaches callers and submissions instead of deleting them, so history survives (shown as "No offer").
export async function deleteOffer(formData: FormData) {
  await requireAdminCaller();

  const offerId = String(formData.get("offerId") ?? "");
  if (!offerId) return;

  await prisma.$transaction([
    prisma.caller.updateMany({ where: { offerId }, data: { offerId: null } }),
    prisma.eodSubmission.updateMany({ where: { offerId }, data: { offerId: null } }),
    prisma.offer.delete({ where: { id: offerId } }),
  ]);

  revalidatePath("/admin");
  revalidatePath("/admin/attribution");
  revalidatePath("/client");
}

export async function deleteClient(formData: FormData) {
  await requireAdminCaller();

  const clientId = String(formData.get("clientId") ?? "");
  if (!clientId) return;

  const offerIds = (
    await prisma.offer.findMany({ where: { clientId }, select: { id: true } })
  ).map((o) => o.id);

  await prisma.$transaction([
    prisma.caller.updateMany({
      where: { OR: [{ clientId }, { offerId: { in: offerIds } }] },
      data: { clientId: null, offerId: null },
    }),
    prisma.eodSubmission.updateMany({
      where: { OR: [{ clientId }, { offerId: { in: offerIds } }] },
      data: { clientId: null, offerId: null },
    }),
    prisma.offer.deleteMany({ where: { clientId } }),
    prisma.client.delete({ where: { id: clientId } }),
  ]);

  revalidatePath("/admin");
  revalidatePath("/admin/attribution");
  revalidatePath("/client");
}

export async function inviteClientUser(formData: FormData) {
  await requireAdminCaller();

  const email = String(formData.get("email") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const clientId = String(formData.get("clientId") ?? "");
  if (!email || !name || !clientId) return;

  const existing = await prisma.caller.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
  });
  if (existing && existing.role !== "CLIENT") {
    throw new Error("That email already belongs to a caller or admin.");
  }

  const client = await clerkClient();
  await client.invitations.createInvitation({
    emailAddress: email,
    redirectUrl: "/sign-up",
  });

  await prisma.caller.upsert({
    where: { email },
    create: {
      name,
      email,
      role: "CLIENT",
      clientId,
      clerkUserId: `pending:${email}`,
    },
    update: { role: "CLIENT", clientId },
  });

  revalidatePath("/admin");
}

export async function createPayoutStructure(formData: FormData) {
  await requireAdminCaller();

  const name = String(formData.get("name") ?? "").trim();
  const baseRate = Number(formData.get("baseRate") ?? 0);
  const ratePerSet = Number(formData.get("ratePerSet") ?? 0);
  const ratePerLead = Number(formData.get("ratePerLead") ?? 0);

  if (!name) return;

  await prisma.payoutStructure.create({
    data: { name, baseRate, ratePerSet, ratePerLead },
  });

  revalidatePath("/admin");
}

export async function inviteAdmin(formData: FormData) {
  await requireAdminCaller();

  const email = String(formData.get("email") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  if (!email || !name) return;

  const client = await clerkClient();
  await client.invitations.createInvitation({
    emailAddress: email,
    redirectUrl: "/sign-up",
  });

  await prisma.caller.upsert({
    where: { email },
    create: {
      name,
      email,
      role: "ADMIN",
      clerkUserId: `pending:${email}`,
    },
    update: { role: "ADMIN" },
  });

  revalidatePath("/admin");
}

export async function claimFirstAdmin() {
  const existingAdminCount = await prisma.caller.count({
    where: { role: "ADMIN" },
  });
  if (existingAdminCount > 0) {
    throw new Error("An admin already exists.");
  }

  const { currentUser } = await import("@clerk/nextjs/server");
  const user = await currentUser();
  if (!user) throw new Error("Not signed in.");

  const primary = user.emailAddresses.find(
    (emailAddress) => emailAddress.id === user.primaryEmailAddressId,
  );
  if (primary?.verification?.status !== "verified") throw new Error("Verify your email first.");
  const primaryEmail = primary.emailAddress;

  await prisma.caller.upsert({
    where: { email: primaryEmail },
    create: {
      name: user.fullName ?? primaryEmail,
      email: primaryEmail,
      role: "ADMIN",
      clerkUserId: user.id,
    },
    update: { role: "ADMIN", clerkUserId: user.id },
  });

  revalidatePath("/admin");
}
