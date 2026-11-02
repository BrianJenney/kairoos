import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

interface TallyField {
  key: string;
  label: string;
  type: string;
  value: string | number | null;
}

interface TallyWebhookPayload {
  eventId: string;
  eventType: string;
  data: {
    fields: TallyField[];
  };
}

function findFieldValue(fields: TallyField[], labelKeyword: string) {
  const match = fields.find((field) =>
    field.label.toLowerCase().includes(labelKeyword),
  );
  return match?.value ?? null;
}

function toNumber(value: string | number | null) {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "") return Number(value);
  return 0;
}

function toText(value: string | number | null) {
  if (typeof value === "string" && value.trim() !== "") return value;
  return null;
}

export async function POST(request: NextRequest) {
  const providedSecret = request.nextUrl.searchParams.get("secret");
  if (providedSecret !== process.env.TALLY_WEBHOOK_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const payload = (await request.json()) as TallyWebhookPayload;
  const fields = payload.data.fields;

  const email = findFieldValue(fields, "email");
  if (!email || typeof email !== "string") {
    return NextResponse.json(
      { error: "Submission is missing an email field" },
      { status: 400 },
    );
  }

  const caller = await prisma.caller.findUnique({ where: { email } });
  if (!caller) {
    return NextResponse.json(
      { error: `No caller found with email ${email}` },
      { status: 404 },
    );
  }

  // Tally has no client/offer field, so tag only when the caller has exactly one offer
  const links = await prisma.callerOffer.findMany({
    where: { callerId: caller.id },
    include: { offer: true },
  });
  const sole = links.length === 1 ? links[0].offer : null;

  const submission = await prisma.eodSubmission.upsert({
    where: { tallyResponseId: payload.eventId },
    create: {
      callerId: caller.id,
      offerId: sole?.id ?? null,
      clientId: sole?.clientId ?? null,
      reportDate: new Date(),
      dials: toNumber(findFieldValue(fields, "dial")),
      pickups: toNumber(findFieldValue(fields, "pickup")),
      sets: toNumber(findFieldValue(fields, "set")),
      leads: toNumber(findFieldValue(fields, "lead")),
      notes: toText(findFieldValue(fields, "note")),
      tallyResponseId: payload.eventId,
    },
    update: {},
  });

  return NextResponse.json({ submissionId: submission.id }, { status: 201 });
}
