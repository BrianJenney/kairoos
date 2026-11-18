import { timingSafeEqual } from "crypto";
import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { resolveEodClient } from "@/lib/eodAttribution";
import { formatIsoDate, reportDateForSubmission } from "@/lib/eodDate";
import { prisma } from "@/lib/prisma";
import { saveEodReport } from "@/lib/saveEodReport";
import { DEFAULT_TALLY_FORM_ID, parseTallyPayload, type ParsedTallyEod } from "@/lib/tallyEod";

function secretMatches(provided: string | null, expected: string | undefined) {
  if (!provided || !expected) return false;
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

async function findCaller(parsed: ParsedTallyEod) {
  if (parsed.email) {
    return prisma.caller.findFirst({
      where: { email: { equals: parsed.email, mode: "insensitive" }, role: "CALLER" },
    });
  }
  if (!parsed.callerName) return null;
  const matches = await prisma.caller.findMany({
    where: { name: { equals: parsed.callerName, mode: "insensitive" }, role: "CALLER" },
  });
  return matches.length === 1 ? matches[0] : null;
}

export async function POST(request: NextRequest) {
  const providedSecret = request.nextUrl.searchParams.get("secret");
  if (!secretMatches(providedSecret, process.env.TALLY_WEBHOOK_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = parseTallyPayload(body);
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  if (parsed.eventType && parsed.eventType !== "FORM_RESPONSE") {
    return NextResponse.json({ ignored: true });
  }

  const expectedForm = process.env.TALLY_FORM_ID || DEFAULT_TALLY_FORM_ID;
  if (parsed.formId && parsed.formId !== expectedForm) {
    return NextResponse.json({ error: "Unexpected Tally form" }, { status: 400 });
  }

  const caller = await findCaller(parsed);
  if (!caller) {
    return NextResponse.json({ error: "No caller matches this submission" }, { status: 404 });
  }

  const [clients, offers, links] = await Promise.all([
    prisma.client.findMany({ select: { id: true, name: true } }),
    prisma.offer.findMany({ select: { id: true, name: true, clientId: true } }),
    prisma.callerOffer.findMany({ where: { callerId: caller.id }, select: { offerId: true } }),
  ]);
  const attributed = resolveEodClient({
    clientName: parsed.clientName,
    offerName: parsed.offerName,
    clients,
    offers,
    callerOfferIds: links.map((link) => link.offerId),
  });
  const reportDate = reportDateForSubmission(parsed);

  const saved = await saveEodReport(
    caller.id,
    attributed.offerId,
    reportDate,
    {
      dials: parsed.dials,
      pickups: parsed.pickups,
      sets: parsed.sets,
      leads: parsed.leads,
      notes: parsed.notes,
      observations: parsed.observations,
      problems: parsed.problems,
      wins: parsed.wins,
      objections: parsed.objections,
    },
    { clientId: attributed.clientId, tallyResponseId: parsed.responseId },
  );

  revalidatePath("/client");
  revalidatePath("/dashboard");
  revalidatePath("/admin");
  revalidatePath("/admin/submissions");

  return NextResponse.json(
    {
      submissionId: saved.id,
      clientId: saved.clientId,
      reportDate: formatIsoDate(reportDate),
      warning: attributed.warning,
    },
    { status: 201 },
  );
}
