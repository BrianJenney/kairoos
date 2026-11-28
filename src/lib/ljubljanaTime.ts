const ZONE = "Europe/Ljubljana";

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

export function zonedParts(date: Date, timeZone = ZONE): ZonedParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const bag = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  let hour = Number(bag.hour);
  // Some ICU builds report midnight as 24.
  if (hour === 24) hour = 0;
  return {
    year: Number(bag.year),
    month: Number(bag.month),
    day: Number(bag.day),
    hour,
    minute: Number(bag.minute),
  };
}

export function formatIsoDate(parts: Pick<ZonedParts, "year" | "month" | "day">): string {
  const month = String(parts.month).padStart(2, "0");
  const day = String(parts.day).padStart(2, "0");
  return `${parts.year}-${month}-${day}`;
}

export function ljubljanaDate(date: Date): string {
  return formatIsoDate(zonedParts(date));
}

export function addCalendarDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  utc.setUTCDate(utc.getUTCDate() + days);
  return utc.toISOString().slice(0, 10);
}

export function ljubljanaYesterday(now: Date): string {
  return addCalendarDays(ljubljanaDate(now), -1);
}

export function dateFromIso(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

export function isoFromDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Hourly cron is UTC. The rebuild itself runs only at 09:00 Europe/Ljubljana,
 * which is 07:00 UTC in summer and 08:00 UTC in winter. Later the same local
 * day, a missed 09:00 run still rebuilds once.
 */
export function shouldRebuildYesterday(now: Date, alreadyReconciled: boolean, force = false): boolean {
  if (force) return true;
  const hour = zonedParts(now).hour;
  if (hour === 9) return true;
  return hour > 9 && !alreadyReconciled;
}
