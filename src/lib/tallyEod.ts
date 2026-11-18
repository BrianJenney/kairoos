import { parseReportDate } from "@/lib/eodDate";

export const DEFAULT_TALLY_FORM_ID = "Y5XvbB";

interface FieldRule {
  key: FieldKey;
  labels: string[];
}

type FieldKey =
  | "email"
  | "callerName"
  | "clientName"
  | "offerName"
  | "dials"
  | "pickups"
  | "sets"
  | "leads"
  | "observations"
  | "problems"
  | "wins"
  | "objections"
  | "notes"
  | "reportDate";

const FIELD_RULES: FieldRule[] = [
  { key: "email", labels: ["e-mail", "email"] },
  { key: "clientName", labels: ["client", "account", "campaign", "company"] },
  { key: "callerName", labels: ["caller name", "your name", "caller", "name"] },
  { key: "offerName", labels: ["offer"] },
  { key: "dials", labels: ["calls made", "call made", "dials", "dial", "calls"] },
  { key: "pickups", labels: ["contacts", "contact", "pickups", "pick ups", "pickup", "pick up"] },
  { key: "sets", labels: ["meetings booked", "meeting booked", "set calls", "meetings", "sets", "booked"] },
  { key: "leads", labels: ["conversions", "conversion", "leads", "lead"] },
  { key: "observations", labels: ["observation"] },
  { key: "problems", labels: ["problem", "issue", "blocker"] },
  { key: "wins", labels: ["win"] },
  { key: "objections", labels: ["objection"] },
  { key: "notes", labels: ["notes", "note", "comment"] },
  { key: "reportDate", labels: ["report date", "eod date", "date"] },
];

export interface ParsedTallyEod {
  eventType: string | null;
  formId: string | null;
  responseId: string | null;
  submittedAt: Date | null;
  email: string | null;
  callerName: string | null;
  clientName: string | null;
  offerName: string | null;
  explicitDate: Date | null;
  dials: number;
  pickups: number;
  sets: number;
  leads: number;
  notes?: string | null;
  observations?: string | null;
  problems?: string | null;
  wins?: string | null;
  objections?: string | null;
}

export function tallyValueToString(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed || null;
  }
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  if (Array.isArray(value)) {
    const parts = value.map((item) => tallyValueToString(item)).filter((item): item is string => Boolean(item));
    return parts.length > 0 ? parts.join(", ") : null;
  }
  if (value && typeof value === "object" && "text" in value) {
    return tallyValueToString((value as { text: unknown }).text);
  }
  return null;
}

function classifyLabel(label: string): { key: FieldKey; specificity: number } | null {
  const normalized = label.toLowerCase();
  let best: { key: FieldKey; specificity: number } | null = null;
  for (const rule of FIELD_RULES) {
    for (const keyword of rule.labels) {
      if (!normalized.includes(keyword)) continue;
      if (!best || keyword.length > best.specificity) {
        best = { key: rule.key, specificity: keyword.length };
      }
    }
  }
  return best;
}

function fieldText(field: { value?: unknown; options?: unknown }): string | null {
  const direct = tallyValueToString(field.value);
  const options = Array.isArray(field.options)
    ? field.options.flatMap((option) => {
        if (!option || typeof option !== "object") return [];
        const record = option as { id?: unknown; text?: unknown };
        const id = typeof record.id === "string" ? record.id : null;
        const text = tallyValueToString(record.text);
        return id && text ? [{ id, text }] : [];
      })
    : [];
  if (!direct || options.length === 0) return direct;

  const selected = Array.isArray(field.value)
    ? field.value.map((item) => tallyValueToString(item)).filter((item): item is string => Boolean(item))
    : [direct];
  const labels = selected.map((item) => options.find((option) => option.id === item)?.text ?? item);
  const resolved = labels.filter(Boolean).join(", ");
  return resolved || direct;
}

function toCount(raw: string | null): number {
  if (!raw) return 0;
  const parsed = Number(raw.replace(/,/g, "").trim());
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.round(parsed));
}

function readFields(fields: unknown): Map<FieldKey, string> {
  const found = new Map<FieldKey, string>();
  if (!Array.isArray(fields)) return found;
  for (const field of fields) {
    if (!field || typeof field !== "object") continue;
    const label = "label" in field && typeof field.label === "string" ? field.label : "";
    if (!label) continue;
    const classified = classifyLabel(label);
    if (!classified || found.has(classified.key)) continue;
    const text = fieldText(field);
    if (text) found.set(classified.key, text);
    else found.set(classified.key, "");
  }
  return found;
}

export function parseTallyPayload(payload: unknown): ParsedTallyEod | { error: string } {
  if (!payload || typeof payload !== "object") return { error: "Expected a JSON object" };
  const record = payload as Record<string, unknown>;
  const data = record.data && typeof record.data === "object" ? (record.data as Record<string, unknown>) : null;
  if (!data || !Array.isArray(data.fields)) return { error: "Tally payload is missing data.fields" };

  const fields = readFields(data.fields);
  const submittedRaw = typeof data.createdAt === "string" ? data.createdAt : null;
  const submittedAt = submittedRaw ? new Date(submittedRaw) : null;
  const responseId =
    (typeof data.responseId === "string" && data.responseId) ||
    (typeof data.submissionId === "string" && data.submissionId) ||
    (typeof record.eventId === "string" && record.eventId) ||
    null;

  const parsed: ParsedTallyEod = {
    eventType: typeof record.eventType === "string" ? record.eventType : null,
    formId: typeof data.formId === "string" ? data.formId : null,
    responseId,
    submittedAt: submittedAt && !Number.isNaN(submittedAt.getTime()) ? submittedAt : null,
    email: fields.get("email") || null,
    callerName: fields.get("callerName") || null,
    clientName: fields.get("clientName") || null,
    offerName: fields.get("offerName") || null,
    explicitDate: fields.has("reportDate") ? parseReportDate(fields.get("reportDate") || "") : null,
    dials: toCount(fields.get("dials") ?? null),
    pickups: toCount(fields.get("pickups") ?? null),
    sets: toCount(fields.get("sets") ?? null),
    leads: toCount(fields.get("leads") ?? null),
  };

  for (const key of ["notes", "observations", "problems", "wins", "objections"] as const) {
    if (!fields.has(key)) continue;
    const text = fields.get(key)?.trim() || null;
    parsed[key] = text;
  }

  return parsed;
}
