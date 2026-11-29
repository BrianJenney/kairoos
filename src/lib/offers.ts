import { cleanText } from "@/lib/text";

// One canonical offer per client. EOD dropdowns, roster free text, CRM short
// names, and handoff client inboxes all resolve through this table.

export const PILOT_OFFER_KEY = "yummy-image-media";

export interface CanonicalOffer {
  key: string;
  canonical: string;
  aliases: readonly string[];
  /** Client inboxes setters type on the general handoff form. */
  emails: readonly string[];
  /** Match every address at these domains. Used only where the whole domain is one client. */
  domains: readonly string[];
}

export const OFFERS: readonly CanonicalOffer[] = [
  {
    key: "kairo",
    canonical: "Kairo",
    aliases: ["kairo", "kairos", "kairos scales"],
    emails: ["tian@kairoscales.com"],
    domains: [],
  },
  {
    key: "society-web-solutions",
    canonical: "Society Web Solutions",
    aliases: ["society web solutions", "sws", "society web"],
    emails: ["rick@societywebsolutions.com"],
    domains: [],
  },
  {
    key: "yummy-image-media",
    canonical: "Yummy Image Media",
    aliases: ["yummy image media", "yummy media", "yummy imagemedia", "yim"],
    emails: ["anthony@yummyimagemedia.com", "skool@yummyimagemedia.com"],
    domains: ["yummyimagemedia.com"],
  },
  {
    key: "ricfit",
    canonical: "RicFit",
    aliases: ["ricfit", "ric fit"],
    emails: ["tobi@ricfittraining.com"],
    domains: [],
  },
  {
    key: "marketplace-officer",
    canonical: "Marketplace Officer",
    aliases: ["marketplace officer", "mpo", "chief marketplace officer"],
    emails: ["william@marketplaceofficer.com", "kate@marketplaceofficer.com"],
    domains: [],
  },
  {
    key: "st8",
    canonical: "ST8 Creative Solutions",
    aliases: ["st8", "st8 creative solutions", "st8 creative", "st 8"],
    emails: [],
    domains: [],
  },
  {
    key: "santidenty",
    canonical: "Santidenty",
    aliases: ["santidenty"],
    emails: [],
    domains: [],
  },
  {
    key: "abcns",
    canonical: "ABCNS",
    aliases: ["abcns"],
    emails: [],
    domains: [],
  },
  {
    key: "precog",
    canonical: "Precog",
    aliases: ["precog", "pre cog"],
    emails: [],
    domains: [],
  },
  {
    key: "alvearium-cyber",
    canonical: "Alvearium Cyber",
    aliases: ["alvearium cyber", "alverium cyber", "alvearium", "alverium"],
    emails: [],
    domains: [],
  },
  {
    key: "jewelry-genies",
    canonical: "Jewelry Genies",
    aliases: ["jewelry genies", "jewellery genies"],
    emails: [],
    domains: [],
  },
  {
    key: "tg-security",
    canonical: "TG Security",
    aliases: ["tg security"],
    emails: [],
    domains: [],
  },
  {
    key: "rankx",
    canonical: "RankX",
    aliases: ["rankx", "rank x"],
    emails: ["daniel@rankx.co", "daniel@rankx.com"],
    domains: [],
  },
];

const OFFER_BY_KEY = new Map(OFFERS.map((offer) => [offer.key, offer]));

export function offerByKey(key: string): CanonicalOffer | null {
  return OFFER_BY_KEY.get(key) ?? null;
}

export function offerDisplayName(key: string): string {
  return offerByKey(key)?.canonical ?? key;
}

/** Fold case, punctuation, and extra spaces so "YUMMY IMAGE MEDIA" and "Yummy Media" compare. */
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
  return OFFERS.find((offer) => offer.aliases.some((alias) => alias === label)) ?? null;
}

export function offerFromClientEmail(value: string | null | undefined): CanonicalOffer | null {
  const email = value ? cleanText(value).toLowerCase().replace(/\s+/g, "") : "";
  if (!email || !email.includes("@")) return null;
  const domain = email.split("@")[1] ?? "";
  return (
    OFFERS.find((offer) => offer.emails.some((known) => known === email)) ??
    OFFERS.find((offer) => offer.domains.some((known) => known === domain)) ??
    null
  );
}

export type OfferAllowlist = readonly string[] | "*";

/** Unset means the pilot offer only. "*" turns the new numbers on for every canonical offer. */
export function resolveAllowlist(raw: string | undefined | null): OfferAllowlist {
  const value = raw?.trim();
  if (!value) return [PILOT_OFFER_KEY];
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
