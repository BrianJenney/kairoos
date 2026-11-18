import { parseReportDate } from "@/lib/eodDate";
import { tallyValueToString } from "@/lib/tallyEod";

export interface EodCsvRow {
  line: number;
  callerEmail: string | null;
  callerName: string | null;
  clientName: string | null;
  offerName: string | null;
  reportDate: Date | null;
  dials: number;
  pickups: number;
  sets: number;
  leads: number;
  notes: string | null;
  observations: string | null;
  problems: string | null;
  wins: string | null;
  objections: string | null;
  error: string | null;
}

type ColumnKey =
  | "callerEmail"
  | "callerName"
  | "clientName"
  | "offerName"
  | "reportDate"
  | "dials"
  | "pickups"
  | "sets"
  | "leads"
  | "notes"
  | "observations"
  | "problems"
  | "wins"
  | "objections";

const COLUMN_RULES: { key: ColumnKey; labels: string[] }[] = [
  { key: "callerEmail", labels: ["caller email", "e-mail", "email"] },
  { key: "reportDate", labels: ["report date", "eod date", "date"] },
  { key: "clientName", labels: ["client", "account", "campaign", "company", "tab"] },
  { key: "callerName", labels: ["caller name", "caller", "name"] },
  { key: "offerName", labels: ["offer"] },
  { key: "dials", labels: ["calls made", "call made", "dials", "dial", "calls"] },
  { key: "pickups", labels: ["contacts", "contact", "pickups", "pickup"] },
  { key: "sets", labels: ["meetings booked", "meeting booked", "set calls", "meetings", "sets", "booked"] },
  { key: "leads", labels: ["conversions", "conversion", "leads", "lead"] },
  { key: "observations", labels: ["observation"] },
  { key: "problems", labels: ["problem", "issue"] },
  { key: "wins", labels: ["win"] },
  { key: "objections", labels: ["objection"] },
  { key: "notes", labels: ["notes", "note"] },
];

function classifyHeader(label: string): { key: ColumnKey; specificity: number } | null {
  const normalized = label.toLowerCase().trim();
  let best: { key: ColumnKey; specificity: number } | null = null;
  for (const rule of COLUMN_RULES) {
    for (const keyword of rule.labels) {
      if (normalized !== keyword && !normalized.includes(keyword)) continue;
      if (!best || keyword.length > best.specificity) {
        best = { key: rule.key, specificity: keyword.length };
      }
    }
  }
  return best;
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  const source = text.replace(/^\uFEFF/, "");

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (inQuotes) {
      if (character === '"') {
        if (source[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += character;
      }
      continue;
    }
    if (character === '"') {
      inQuotes = true;
    } else if (character === ",") {
      row.push(cell);
      cell = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && source[index + 1] === "\n") index += 1;
      row.push(cell);
      cell = "";
      if (row.some((value) => value.trim() !== "")) rows.push(row);
      row = [];
    } else {
      cell += character;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((value) => value.trim() !== "")) rows.push(row);
  }
  return rows;
}

function headerMap(cells: string[]): Map<ColumnKey, number> | null {
  const map = new Map<ColumnKey, number>();
  cells.forEach((cell, index) => {
    const classified = classifyHeader(cell);
    if (!classified || map.has(classified.key)) return;
    map.set(classified.key, index);
  });
  const hasMetric = ["dials", "pickups", "sets", "leads"].some((key) => map.has(key as ColumnKey));
  const hasWho = map.has("callerEmail") || map.has("callerName");
  const hasDate = map.has("reportDate");
  if (!hasMetric || !hasWho || !hasDate) return null;
  return map;
}

function cellAt(row: string[], map: Map<ColumnKey, number>, key: ColumnKey): string {
  const index = map.get(key);
  if (index === undefined) return "";
  return (row[index] ?? "").trim();
}

function toCount(raw: string): number {
  if (!raw) return 0;
  const parsed = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.round(parsed));
}

export function parseEodCsv(text: string, options?: { clientName?: string }): EodCsvRow[] {
  const table = parseCsv(text);
  let headerIndex = -1;
  let columns: Map<ColumnKey, number> | null = null;
  for (let index = 0; index < Math.min(table.length, 15); index += 1) {
    const mapped = headerMap(table[index]);
    if (mapped) {
      headerIndex = index;
      columns = mapped;
      break;
    }
  }
  if (!columns || headerIndex < 0) {
    return [
      {
        line: 1,
        callerEmail: null,
        callerName: null,
        clientName: null,
        offerName: null,
        reportDate: null,
        dials: 0,
        pickups: 0,
        sets: 0,
        leads: 0,
        notes: null,
        observations: null,
        problems: null,
        wins: null,
        objections: null,
        error: "No header row with a date, a caller, and at least one metric.",
      },
    ];
  }

  const fallbackClient = options?.clientName?.trim() || null;
  const rows: EodCsvRow[] = [];
  for (let index = headerIndex + 1; index < table.length; index += 1) {
    const source = table[index];
    const callerEmail = cellAt(source, columns, "callerEmail") || null;
    const callerName = cellAt(source, columns, "callerName") || null;
    const clientFromCell = cellAt(source, columns, "clientName");
    const clientName = clientFromCell || fallbackClient;
    const dateRaw = cellAt(source, columns, "reportDate");
    const reportDate = dateRaw ? parseReportDate(dateRaw) : null;
    let error: string | null = null;
    if (!callerEmail && !callerName) error = "Missing caller email and name.";
    else if (!dateRaw || !reportDate) error = `Unreadable date "${dateRaw || ""}".`;
    else if (!clientName) error = "Missing client. Pass --client when the tab name is the client.";

    rows.push({
      line: index + 1,
      callerEmail,
      callerName,
      clientName,
      offerName: cellAt(source, columns, "offerName") || null,
      reportDate,
      dials: toCount(cellAt(source, columns, "dials")),
      pickups: toCount(cellAt(source, columns, "pickups")),
      sets: toCount(cellAt(source, columns, "sets")),
      leads: toCount(cellAt(source, columns, "leads")),
      notes: tallyValueToString(cellAt(source, columns, "notes")),
      observations: tallyValueToString(cellAt(source, columns, "observations")),
      problems: tallyValueToString(cellAt(source, columns, "problems")),
      wins: tallyValueToString(cellAt(source, columns, "wins")),
      objections: tallyValueToString(cellAt(source, columns, "objections")),
      error,
    });
  }
  return rows;
}
