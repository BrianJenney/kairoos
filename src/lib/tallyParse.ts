import { ljubljanaDate } from "@/lib/ljubljanaTime";

export const EOD_FORM_ID = "Y5XvbB";
export const HANDOFF_FORM_ID = "kbdBoe";
export const RICFIT_FORM_ID = "PR9p9P";

export interface ParsedEod {
  name: string | null;
  email: string | null;
  company: string | null;
  dials: number;
  contacts: number;
  reportedBookings: number;
}

export interface ParsedHandoff {
  setterName: string | null;
  setterEmail: string | null;
  clientEmail: string | null;
  impliedOffer: string | null;
  prospectName: string | null;
  prospectEmail: string | null;
  appointmentText: string | null;
  closerName: string | null;
  closerEmail: string | null;
}

export interface ParsedSubmission {
  ok: true;
  submissionId: string;
  eventId: string | null;
  formId: string;
  submittedAt: Date;
  reportDate: string;
  kind: "eod" | "handoff" | "ignored";
  eod: ParsedEod | null;
  handoff: ParsedHandoff | null;
}

export type ParseResult = ParsedSubmission | { ok: false; error: string };

interface TallyField {
  label?: string;
  value?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function normalizeLabel(label: string): string {
  return label
    .normalize("NFKC")
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function asText(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "string" && value.trim()) return value.trim();
  if (Array.isArray(value)) {
    for (const item of value) {
      const text = asText(item);
      if (text) return text;
    }
  }
  return null;
}

export function asNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (Array.isArray(value)) return asNumber(value[0]);
  return 0;
}

function fieldMap(fields: TallyField[]): Map<string, unknown> {
  const map = new Map<string, unknown>();
  for (const field of fields) {
    if (!field.label) continue;
    map.set(normalizeLabel(field.label), field.value);
  }
  return map;
}

function textAt(fields: Map<string, unknown>, label: string): string | null {
  return asText(fields.get(label));
}

export function parseTallyPayload(payload: unknown, now = new Date()): ParseResult {
  if (!isRecord(payload) || !isRecord(payload.data)) {
    return { ok: false, error: "Tally payload is missing data.fields" };
  }
  const data = payload.data;
  const rawFields = data.fields;
  if (!Array.isArray(rawFields)) {
    return { ok: false, error: "Tally payload is missing data.fields" };
  }
  const eventId = typeof payload.eventId === "string" && payload.eventId.trim() ? payload.eventId.trim() : null;
  const submissionId = asText(data.submissionId) ?? asText(data.responseId) ?? eventId;
  if (!submissionId) return { ok: false, error: "Tally payload is missing a submission id" };

  const submittedAt = parseSubmittedAt(data.createdAt ?? payload.createdAt, now);
  const formId = asText(data.formId) ?? "";
  const fields = fieldMap(
    rawFields.filter(isRecord).map((field) => ({
      label: typeof field.label === "string" ? field.label : undefined,
      value: field.value,
    })),
  );
  const kind = detectKind(formId, fields);
  return {
    ok: true,
    submissionId,
    eventId,
    formId: formId || kind,
    submittedAt,
    reportDate: ljubljanaDate(submittedAt),
    kind,
    eod: kind === "eod" ? parseEod(fields) : null,
    handoff: kind === "handoff" ? parseHandoff(formId, fields) : null,
  };
}

function parseSubmittedAt(value: unknown, now: Date): Date {
  if (typeof value === "string" && value.trim()) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return now;
}

function detectKind(formId: string, fields: Map<string, unknown>): "eod" | "handoff" | "ignored" {
  if (formId === EOD_FORM_ID) return "eod";
  if (formId === HANDOFF_FORM_ID || formId === RICFIT_FORM_ID) return "handoff";
  if (fields.has("dials today") || fields.has("dials") || fields.has("name of the company")) return "eod";
  if (
    fields.has("prospect's email") ||
    fields.has("player's email") ||
    fields.has("client's email") ||
    fields.has("closer's email")
  ) {
    return "handoff";
  }
  return "ignored";
}

function parseEod(fields: Map<string, unknown>): ParsedEod {
  return {
    name: textAt(fields, "name"),
    email: textAt(fields, "your email") ?? textAt(fields, "email"),
    company: textAt(fields, "name of the company") ?? textAt(fields, "company"),
    dials: asNumber(fields.get("dials today") ?? fields.get("dials") ?? fields.get("dial")),
    contacts: asNumber(
      fields.get("contacts today") ?? fields.get("contacts") ?? fields.get("pickups") ?? fields.get("pickup"),
    ),
    reportedBookings: asNumber(
      fields.get("calls booked today") ?? fields.get("booked") ?? fields.get("sets") ?? fields.get("set"),
    ),
  };
}

function parseHandoff(formId: string, fields: Map<string, unknown>): ParsedHandoff {
  const ricfit = formId === RICFIT_FORM_ID || fields.has("player's email") || fields.has("closer's email");
  const timezone = textAt(fields, "prospect's time zone");
  const when = textAt(fields, "date and time");
  return {
    setterName: textAt(fields, "your name") ?? (ricfit ? null : textAt(fields, "name")),
    setterEmail: textAt(fields, "your email"),
    clientEmail: ricfit ? null : textAt(fields, "client's email"),
    impliedOffer: ricfit ? "RicFit" : null,
    prospectName: ricfit ? textAt(fields, "player's name") : textAt(fields, "prospect's name"),
    prospectEmail: ricfit ? textAt(fields, "player's email") : textAt(fields, "prospect's email"),
    appointmentText: [when, timezone].filter(Boolean).join(" ") || null,
    closerName: textAt(fields, "closer's name"),
    closerEmail: textAt(fields, "closer's email"),
  };
}
