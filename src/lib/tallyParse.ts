import { ljubljanaDate } from "@/lib/ljubljanaTime";
import { cleanText } from "@/lib/text";
import { directory } from "@/lib/directory";

const MAX_DAILY_COUNT = 100_000;


export interface ParsedEod {
  name: string | null;
  email: string | null;
  company: string | null;
  dials: number;
  contacts: number;
  reportedBookings: number;
  /** False when a count was present but not a whole number we can store. */
  countsValid: boolean;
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
  return cleanText(label).replace(/[\u2018\u2019\u2032´]/g, "'").replace(/\s+/g, " ").toLowerCase();
}

export function asText(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "string") {
    const text = cleanText(value);
    return text ? text : null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const text = asText(item);
      if (text) return text;
    }
  }
  return null;
}

/** Missing counts are zero. Present garbage, negatives, fractions, and absurd totals are rejected. */
export function parseCount(value: unknown): { ok: true; value: number } | { ok: false } {
  if (value == null) return { ok: true, value: 0 };
  if (Array.isArray(value)) {
    if (value.length === 0) return { ok: true, value: 0 };
    return parseCount(value[0]);
  }
  if (typeof value === "string" && cleanText(value) === "") return { ok: true, value: 0 };
  const numeric =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number(cleanText(value).replace(/,/g, ""))
        : Number.NaN;
  if (!Number.isInteger(numeric) || numeric < 0 || numeric > MAX_DAILY_COUNT) return { ok: false };
  return { ok: true, value: numeric };
}

export function recordedIds(submissionId: string, eventId: string | null): string[] {
  if (eventId && eventId !== submissionId) return [submissionId, eventId];
  return [submissionId];
}

export function overlapsRecorded(ids: readonly string[], known: readonly string[]): boolean {
  const seen = new Set(known);
  return ids.some((id) => seen.has(id));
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
  const forms = directory().tallyForms;
  if (forms.eod.includes(formId)) return "eod";
  if (forms.handoff.includes(formId) || forms.playerHandoff?.formId === formId) return "handoff";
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
  const dials = parseCount(fields.get("dials today") ?? fields.get("dials") ?? fields.get("dial"));
  const contacts = parseCount(
    fields.get("contacts today") ?? fields.get("contacts") ?? fields.get("pickups") ?? fields.get("pickup"),
  );
  const reportedBookings = parseCount(
    fields.get("calls booked today") ?? fields.get("booked") ?? fields.get("sets") ?? fields.get("set"),
  );
  const countsValid = dials.ok && contacts.ok && reportedBookings.ok;
  return {
    name: textAt(fields, "name"),
    email: textAt(fields, "your email") ?? textAt(fields, "email"),
    company: textAt(fields, "name of the company") ?? textAt(fields, "company"),
    dials: dials.ok ? dials.value : 0,
    contacts: contacts.ok ? contacts.value : 0,
    reportedBookings: reportedBookings.ok ? reportedBookings.value : 0,
    countsValid,
  };
}

function parseHandoff(formId: string, fields: Map<string, unknown>): ParsedHandoff {
  const playerForm = directory().tallyForms.playerHandoff;
  const player = formId === playerForm?.formId || fields.has("player's email") || fields.has("closer's email");
  const timezone = textAt(fields, "prospect's time zone");
  const when = textAt(fields, "date and time");
  return {
    setterName: textAt(fields, "your name") ?? (player ? null : textAt(fields, "name")),
    setterEmail: textAt(fields, "your email"),
    clientEmail: player ? null : textAt(fields, "client's email"),
    impliedOffer: player ? (playerForm?.offer ?? null) : null,
    prospectName: player ? textAt(fields, "player's name") : textAt(fields, "prospect's name"),
    prospectEmail: player ? textAt(fields, "player's email") : textAt(fields, "prospect's email"),
    appointmentText: [when, timezone].filter(Boolean).join(" ") || null,
    closerName: textAt(fields, "closer's name"),
    closerEmail: textAt(fields, "closer's email"),
  };
}
