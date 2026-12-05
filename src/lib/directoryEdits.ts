import type { CanonicalOffer, Directory } from "@/lib/directory";
import { normalizeOfferLabel } from "@/lib/offers";
import { normalizeEmail, normalizePersonName } from "@/lib/roster";

export class DirectoryEditError extends Error {}

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

export function splitList(text: string): string[] {
  return text
    .split(/[,\n]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function offerKeyFromName(name: string): string {
  return normalizeOfferLabel(name).replace(/ /g, "-");
}

export interface OfferInput {
  key?: string;
  canonical: string;
  aliases: string;
  emails: string;
  domains: string;
}

export function upsertOffer(current: Directory, input: OfferInput): Directory {
  const canonical = input.canonical.trim();
  if (!canonical) throw new DirectoryEditError("A client needs a name.");
  const key = input.key?.trim() || offerKeyFromName(canonical);
  if (!key) throw new DirectoryEditError("Use letters or numbers in the client name.");

  const emails = splitList(input.emails).map((value) => {
    const email = normalizeEmail(value);
    if (!email) throw new DirectoryEditError(`${value} is not an email address.`);
    return email;
  });
  const domains = splitList(input.domains).map((value) => value.toLowerCase().replace(/^@/, ""));
  const aliases = unique([normalizeOfferLabel(canonical), ...splitList(input.aliases).map(normalizeOfferLabel)]);

  const taken = current.offers.find(
    (offer) => offer.key !== key && offer.aliases.some((alias) => aliases.includes(alias)),
  );
  if (taken) {
    throw new DirectoryEditError(`One of those names is already used by ${taken.canonical}.`);
  }
  const isNew = !current.offers.some((offer) => offer.key === key);
  if (!input.key?.trim() && !isNew) {
    throw new DirectoryEditError(`${canonical} is already a client.`);
  }

  const offer: CanonicalOffer = { key, canonical, aliases, emails: unique(emails), domains: unique(domains) };
  const offers = isNew
    ? [...current.offers, offer]
    : current.offers.map((existing) => (existing.key === key ? offer : existing));
  const previous = current.offers.find((existing) => existing.key === key);
  const playerHandoff =
    current.tallyForms.playerHandoff && previous && current.tallyForms.playerHandoff.offer === previous.canonical
      ? { ...current.tallyForms.playerHandoff, offer: canonical }
      : current.tallyForms.playerHandoff;
  return { ...current, offers, tallyForms: { ...current.tallyForms, playerHandoff } };
}

export function removeOffer(current: Directory, key: string): Directory {
  const offer = current.offers.find((existing) => existing.key === key);
  if (!offer) return current;
  if (current.pilotOfferKey === key) {
    throw new DirectoryEditError(`${offer.canonical} is the pilot client. Pick another pilot client first.`);
  }
  if (current.tallyForms.playerHandoff?.offer === offer.canonical) {
    throw new DirectoryEditError(`${offer.canonical} owns the player handoff form. Change that form first.`);
  }
  return { ...current, offers: current.offers.filter((existing) => existing.key !== key) };
}

export function setCallerMatch(current: Directory, typed: string, rosterEmail: string): Directory {
  const target = normalizeEmail(rosterEmail);
  if (!target) throw new DirectoryEditError(`${rosterEmail} is not an email address.`);
  const asEmail = normalizeEmail(typed);
  if (asEmail) {
    if (asEmail === target) throw new DirectoryEditError("Those are the same email.");
    return { ...current, callerEmailAliases: { ...current.callerEmailAliases, [asEmail]: target } };
  }
  const name = normalizePersonName(typed);
  if (!name) throw new DirectoryEditError("Enter the email or name the caller typed.");
  return { ...current, callerNameAliases: { ...current.callerNameAliases, [name]: target } };
}

export function removeCallerMatch(current: Directory, typed: string): Directory {
  const emails = { ...current.callerEmailAliases };
  const names = { ...current.callerNameAliases };
  delete emails[typed];
  delete names[typed];
  return { ...current, callerEmailAliases: emails, callerNameAliases: names };
}

export interface SettingsInput {
  pilotOfferKey: string;
  eodForms: string;
  handoffForms: string;
  playerFormId: string;
  playerOfferKey: string;
}

export function updateSettings(current: Directory, input: SettingsInput): Directory {
  if (!current.offers.some((offer) => offer.key === input.pilotOfferKey)) {
    throw new DirectoryEditError("Pick a pilot client from the list.");
  }
  const playerFormId = input.playerFormId.trim();
  const playerOffer = current.offers.find((offer) => offer.key === input.playerOfferKey);
  if (playerFormId && !playerOffer) {
    throw new DirectoryEditError("Pick which client the player handoff form belongs to.");
  }
  return {
    ...current,
    pilotOfferKey: input.pilotOfferKey,
    tallyForms: {
      eod: unique(splitList(input.eodForms)),
      handoff: unique(splitList(input.handoffForms)),
      playerHandoff: playerFormId && playerOffer ? { formId: playerFormId, offer: playerOffer.canonical } : null,
    },
  };
}
