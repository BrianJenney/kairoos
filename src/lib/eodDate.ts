const NEW_YORK = "America/New_York";
const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

export type EodRange = "today" | "7d" | "all";

// The sheet's rule: take the submission instant, subtract 6 hours, then read
// the calendar date in America/New_York. Submissions before 6:00 AM New York
// count for the previous day. Stored as UTC midnight so the date does not
// shift when the server formats it.
export function eodReportDateFromInstant(instant: Date): Date {
  const shifted = new Date(instant.getTime() - SIX_HOURS_MS);
  const formatted = new Intl.DateTimeFormat("en-CA", {
    timeZone: NEW_YORK,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(shifted);
  return parseReportDate(formatted) ?? new Date(Date.UTC(1970, 0, 1));
}

export function reportDateForSubmission(input: {
  explicitDate: Date | null;
  submittedAt: Date | null;
  now?: Date;
}): Date {
  if (input.explicitDate) return input.explicitDate;
  return eodReportDateFromInstant(input.submittedAt ?? input.now ?? new Date());
}

export function parseEodRange(value: string | null | undefined): EodRange {
  if (value === "7d" || value === "all") return value;
  return "today";
}

export function rangeBounds(range: EodRange, now = new Date()): { gte?: Date; lt?: Date } {
  if (range === "all") return {};
  const today = eodReportDateFromInstant(now);
  const lt = new Date(today);
  lt.setUTCDate(lt.getUTCDate() + 1);
  if (range === "today") return { gte: today, lt };
  const gte = new Date(today);
  gte.setUTCDate(gte.getUTCDate() - 6);
  return { gte, lt };
}

export function formatIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function formatReportDate(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function parseReportDate(raw: string): Date | null {
  const value = raw.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(value);
  let year: number;
  let month: number;
  let day: number;
  if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else if (us) {
    month = Number(us[1]);
    day = Number(us[2]);
    year = Number(us[3]);
    if (year < 100) year += 2000;
  } else {
    return null;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}
