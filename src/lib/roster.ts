import { canonicalizeOfferName, type CanonicalOffer } from "@/lib/offers";
import { cleanText } from "@/lib/text";

// Form email → stable roster email. Only pairs we have confirmed are the same person.
const EMAIL_ALIASES: Readonly<Record<string, string>> = {
  "claudiadiaconu76@gmail.com": "claudiaeleven@proton.me",
};

// Normalized form name → stable email, for EODs whose inbox is missing or not on the roster.
const NAME_ALIASES: Readonly<Record<string, string>> = {
  "claudia diaconu": "claudiaeleven@proton.me",
  "diaconu claudia": "claudiaeleven@proton.me",
  "fetni bourhane": "bourhane.fetni7009@gmail.com",
  "bourhane fetni": "bourhane.fetni7009@gmail.com",
  "borhane fetni": "bourhane.fetni7009@gmail.com",
  borhane: "bourhane.fetni7009@gmail.com",
};

/** Column I dropdown. It never means the caller left. */
export type OnboardingStatus = "ACTIVE" | "RAMP_UP" | "ONBOARDING" | "REACHED_OUT";

export interface RosterRowInput {
  fullName?: string | null;
  /** PAS FORM column F (EMAIL). Sometimes a phone number. */
  email?: string | null;
  /** PAS FORM column E (PHONE NUMBER). Sometimes the real email. */
  phone?: string | null;
  /** PAS FORM column G (On Offer). The literal Left means they left that offer. */
  onOffer?: string | null;
  /** PAS FORM column I, header "Column 1". Onboarding status only. */
  status?: string | null;
}

export interface InterpretedRosterRow {
  name: string;
  stableEmail: string | null;
  offer: CanonicalOffer | null;
  /** Column I. Null when blank or not one of the dropdown values. */
  rosterStatus: OnboardingStatus | null;
  /** Column G is Left, ignoring case and surrounding whitespace. */
  left: boolean;
  /** On a real offer, and column I is Active, Ramp up, or Onboarding. */
  working: boolean;
}

export interface DirectoryEntry {
  id: string;
  name: string;
  email: string;
  rosterEmail: string | null;
  rosterStatus: string | null;
}

export interface CallerMatch {
  id: string;
  name: string;
  callerKey: string;
}

export function normalizeEmail(value: string | null | undefined): string | null {
  if (!value) return null;
  const email = cleanText(value).toLowerCase().replace(/\s+/g, "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

export function normalizePersonName(value: string | null | undefined): string {
  if (!value) return "";
  return cleanText(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function aliasEmail(value: string | null | undefined): string | null {
  const email = normalizeEmail(value);
  if (!email) return null;
  return EMAIL_ALIASES[email] ?? email;
}

export function emailForNameAlias(value: string | null | undefined): string | null {
  const name = normalizePersonName(value);
  if (!name) return null;
  return NAME_ALIASES[name] ?? null;
}

/**
 * Column I only. Blank and anything outside the dropdown, including the word Left, is not a status.
 * Left is column G, not this field.
 */
export function onboardingStatus(status: string | null | undefined): OnboardingStatus | null {
  const value = cleanText(status ?? "")
    .toUpperCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
  if (value === "ACTIVE") return "ACTIVE";
  if (value === "RAMP UP") return "RAMP_UP";
  if (value === "ONBOARDING") return "ONBOARDING";
  if (value === "REACHED OUT") return "REACHED_OUT";
  return null;
}

export function isFloorOnboardingStatus(status: OnboardingStatus | null): boolean {
  return status === "ACTIVE" || status === "RAMP_UP" || status === "ONBOARDING";
}

/** Column G. "Left", " LEFT ", and "left" all count. A longer phrase does not. */
export function isLeftOffer(value: string | null | undefined): boolean {
  return cleanText(value ?? "").toLowerCase() === "left";
}

export function interpretRosterRow(row: RosterRowInput): InterpretedRosterRow {
  const fromEmail = normalizeEmail(row.email);
  const fromPhone = normalizeEmail(row.phone);
  const stableEmail = aliasEmail(fromEmail ?? fromPhone);
  const left = isLeftOffer(row.onOffer);
  const offer = left ? null : canonicalizeOfferName(row.onOffer);
  const rosterStatus = onboardingStatus(row.status);
  // Blank column I is not active. On the 29 Nov 2026 roster every blank status
  // was either no offer or On Offer already Left. Nobody on a live offer had a blank status.
  const working = !left && offer !== null && isFloorOnboardingStatus(rosterStatus);
  return {
    name: row.fullName?.trim() || "Unknown",
    stableEmail,
    offer,
    rosterStatus,
    left,
    working,
  };
}

function lookupEmails(entry: DirectoryEntry): string[] {
  return [normalizeEmail(entry.email), normalizeEmail(entry.rosterEmail)].filter(
    (email): email is string => Boolean(email),
  );
}

export function preferredCallerKey(entry: DirectoryEntry): string {
  return normalizeEmail(entry.rosterEmail) ?? normalizeEmail(entry.email) ?? entry.id;
}

function uniqueById(entries: DirectoryEntry[]): DirectoryEntry | null {
  const ids = new Set(entries.map((entry) => entry.id));
  if (ids.size !== 1) return null;
  return entries[0] ?? null;
}

function findByEmail(directory: readonly DirectoryEntry[], email: string | null): DirectoryEntry | null {
  if (!email) return null;
  return uniqueById(directory.filter((entry) => lookupEmails(entry).includes(email)));
}

/**
 * Email first, then a curated name alias, then an exact unique roster name.
 * Similar names are not matched.
 */
export function matchCaller(
  input: { email?: string | null; name?: string | null },
  directory: readonly DirectoryEntry[],
): CallerMatch | null {
  const rawEmail = normalizeEmail(input.email);
  const direct = findByEmail(directory, rawEmail);
  const aliased = direct ?? findByEmail(directory, rawEmail ? (EMAIL_ALIASES[rawEmail] ?? null) : null);
  // A present email that matches nobody is not saved by a name. That would credit the wrong person.
  if (rawEmail && !aliased) return null;
  const fromName = aliased ?? findByEmail(directory, emailForNameAlias(input.name));
  const nameKey = normalizePersonName(input.name);
  const named =
    fromName ??
    (nameKey
      ? uniqueById(directory.filter((entry) => normalizePersonName(entry.name) === nameKey))
      : null);
  if (!named) return null;
  return { id: named.id, name: named.name, callerKey: preferredCallerKey(named) };
}

export function resolveIdentity(
  input: { email?: string | null; name?: string | null },
  directory: readonly DirectoryEntry[],
): { callerId: string | null; callerName: string; callerKey: string } {
  const matched = matchCaller(input, directory);
  if (matched) {
    return { callerId: matched.id, callerName: matched.name, callerKey: matched.callerKey };
  }
  const email = aliasEmail(input.email) ?? emailForNameAlias(input.name);
  if (email) {
    return { callerId: null, callerName: input.name?.trim() || email, callerKey: email };
  }
  const name = input.name?.trim();
  if (name) {
    return { callerId: null, callerName: name, callerKey: `name:${normalizePersonName(name)}` };
  }
  return { callerId: null, callerName: "Unknown", callerKey: "unknown" };
}
