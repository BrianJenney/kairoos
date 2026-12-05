export interface CanonicalOffer {
  key: string;
  canonical: string;
  aliases: readonly string[];
  emails: readonly string[];
  domains: readonly string[];
}

export interface PlayerHandoffForm {
  formId: string;
  offer: string;
}

export interface Directory {
  offers: readonly CanonicalOffer[];
  pilotOfferKey: string;
  callerEmailAliases: Readonly<Record<string, string>>;
  callerNameAliases: Readonly<Record<string, string>>;
  tallyForms: {
    eod: readonly string[];
    handoff: readonly string[];
    playerHandoff: PlayerHandoffForm | null;
  };
}

export const DIRECTORY_ENV = "KAIROOS_DIRECTORY";

let override: Directory | null = null;
let stored: Directory | null = null;
let cached: { raw: string; directory: Directory } | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function strings(value: unknown, path: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    throw new Error(`${DIRECTORY_ENV}: ${path} must be a list of strings`);
  }
  return value;
}

function stringMap(value: unknown, path: string): Record<string, string> {
  if (value === undefined) return {};
  if (!isRecord(value) || !Object.values(value).every((item) => typeof item === "string")) {
    throw new Error(`${DIRECTORY_ENV}: ${path} must map strings to strings`);
  }
  return value as Record<string, string>;
}

function text(value: unknown, path: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${DIRECTORY_ENV}: ${path} is required`);
  }
  return value;
}

export function parseDirectory(raw: string): Directory {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error(`${DIRECTORY_ENV} is not valid JSON`);
  }
  if (!isRecord(data)) throw new Error(`${DIRECTORY_ENV} must be a JSON object`);
  if (!Array.isArray(data.offers)) throw new Error(`${DIRECTORY_ENV}: offers must be a list`);

  const offers = data.offers.map((entry, index): CanonicalOffer => {
    if (!isRecord(entry)) throw new Error(`${DIRECTORY_ENV}: offers[${index}] must be an object`);
    return {
      key: text(entry.key, `offers[${index}].key`),
      canonical: text(entry.canonical, `offers[${index}].canonical`),
      aliases: strings(entry.aliases, `offers[${index}].aliases`),
      emails: strings(entry.emails, `offers[${index}].emails`),
      domains: strings(entry.domains, `offers[${index}].domains`),
    };
  });

  const forms = isRecord(data.tallyForms) ? data.tallyForms : {};
  const player = forms.playerHandoff ?? null;
  if (player !== null && !isRecord(player)) {
    throw new Error(`${DIRECTORY_ENV}: tallyForms.playerHandoff must be an object`);
  }
  const playerHandoff = player
    ? {
        formId: text(player.formId, "tallyForms.playerHandoff.formId"),
        offer: text(player.offer, "tallyForms.playerHandoff.offer"),
      }
    : null;

  const pilotOfferKey = text(data.pilotOfferKey, "pilotOfferKey");
  if (!offers.some((offer) => offer.key === pilotOfferKey)) {
    throw new Error(`${DIRECTORY_ENV}: pilotOfferKey ${pilotOfferKey} is not one of the offers`);
  }

  return {
    offers,
    pilotOfferKey,
    callerEmailAliases: stringMap(data.callerEmailAliases, "callerEmailAliases"),
    callerNameAliases: stringMap(data.callerNameAliases, "callerNameAliases"),
    tallyForms: {
      eod: strings(forms.eod, "tallyForms.eod"),
      handoff: strings(forms.handoff, "tallyForms.handoff"),
      playerHandoff,
    },
  };
}

export function directoryFromEnv(): Directory | null {
  const raw = process.env[DIRECTORY_ENV];
  if (!raw?.trim()) return null;
  if (cached?.raw !== raw) cached = { raw, directory: parseDirectory(raw) };
  return cached.directory;
}

export function directory(): Directory {
  if (override) return override;
  if (stored) return stored;
  const fromEnv = directoryFromEnv();
  if (!fromEnv) {
    throw new Error(`No client directory is saved and ${DIRECTORY_ENV} is not set. See README.`);
  }
  return fromEnv;
}

export function setStoredDirectory(next: Directory | null): void {
  stored = next;
}

export function hasStoredDirectory(): boolean {
  return stored !== null;
}

export function overrideDirectory(next: Directory | null): void {
  override = next;
}
