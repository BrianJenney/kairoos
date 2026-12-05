import { cleanText } from "@/lib/text";
import { directory, type CanonicalOffer } from "@/lib/directory";

export type { CanonicalOffer } from "@/lib/directory";

export function allOffers(): readonly CanonicalOffer[] {
  return directory().offers;
}

export function pilotOfferKey(): string {
  return directory().pilotOfferKey;
}

export function offerByKey(key: string): CanonicalOffer | null {
  return allOffers().find((offer) => offer.key === key) ?? null;
}

export function offerDisplayName(key: string): string {
  return offerByKey(key)?.canonical ?? key;
}

/** Fold case, punctuation, and extra spaces so "ACME MEDIA" and "Acme  Media" compare. */
export function normalizeOfferLabel(value: string): string {
  return cleanText(value)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function canonicalizeOfferName(value: string | null | undefined): CanonicalOffer | null {
  if (!value?.trim()) return null;
  const label = normalizeOfferLabel(value);
  if (!label || label === "left") return null;
  return allOffers().find((offer) => offer.aliases.some((alias) => alias === label)) ?? null;
}

export function offerFromClientEmail(value: string | null | undefined): CanonicalOffer | null {
  const email = value ? cleanText(value).toLowerCase().replace(/\s+/g, "") : "";
  if (!email || !email.includes("@")) return null;
  const domain = email.split("@")[1] ?? "";
  return (
    allOffers().find((offer) => offer.emails.some((known) => known === email)) ??
    allOffers().find((offer) => offer.domains.some((known) => known === domain)) ??
    null
  );
}

export type OfferAllowlist = readonly string[] | "*";

/** Unset means the pilot offer only. "*" turns the new numbers on for every canonical offer. */
export function resolveAllowlist(raw: string | undefined | null): OfferAllowlist {
  const value = raw?.trim();
  if (!value) return [pilotOfferKey()];
  if (value === "*") return "*";
  return value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

export function currentAllowlist(): OfferAllowlist {
  return resolveAllowlist(process.env.METRICS_OFFER_ALLOWLIST);
}

export function offerAllowed(key: string, allowlist: OfferAllowlist = currentAllowlist()): boolean {
  if (!offerByKey(key)) return false;
  return allowlist === "*" || allowlist.includes(key);
}

export function allowlistLabel(allowlist: OfferAllowlist = currentAllowlist()): string {
  if (allowlist === "*") return "All offers";
  return allowlist.map((key) => offerDisplayName(key)).join(", ");
}
