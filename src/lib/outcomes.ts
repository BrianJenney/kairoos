import { BOOKING_OUTCOMES, type BookingOutcome } from "@/lib/metrics";
import { normalizeEmail } from "@/lib/roster";

export function parseOutcome(value: string): BookingOutcome | null {
  return BOOKING_OUTCOMES.find((outcome) => outcome === value) ?? null;
}

export function canLogOutcome(
  user: { role: string; email: string },
  booking: { closerEmail: string | null },
): boolean {
  if (user.role !== "ADMIN" && user.role !== "CLOSER" && user.role !== "CALLER") return false;
  if (user.role === "ADMIN" || user.role === "CLOSER") return true;
  const closer = normalizeEmail(booking.closerEmail);
  const email = normalizeEmail(user.email);
  return Boolean(closer && email && closer === email);
}

export function outcomeLogDecision(
  user: { role: string; email: string } | null,
  booking: { closerEmail: string | null } | null,
): "allowed" | "signed-out" | "forbidden" {
  if (!user) return "signed-out";
  if (!booking || !canLogOutcome(user, booking)) return "forbidden";
  return "allowed";
}

export function outcomeLabel(outcome: BookingOutcome): string {
  switch (outcome) {
    case "SHOWED":
      return "Showed";
    case "NO_SHOW":
      return "No-show";
    case "CLOSED":
      return "Closed";
    case "LOST":
      return "Lost";
  }
}
