// Locale negotiation: cookie > Accept-Language > country > "en".
// Values from the client are untrusted: only exact members of LOCALES are ever returned.

export const LOCALES = [
  "en",
  "it",
  "de",
  "fr",
  "zh",
  "ja",
  "ru",
  "es",
  "ar",
  "fil",
  "fi",
  "el",
  "hi",
  "nb",
  "pl",
  "hr",
  "sq",
  "pt",
  "ro",
  "sl",
  "sk",
  "uk",
] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const RTL_LOCALES: readonly Locale[] = ["ar"];

const SET = new Set<string>(LOCALES);
/** Language subtags that map to one of ours. */
const ALIASES: Record<string, Locale> = { no: "nb", nn: "nb", tl: "fil", sh: "hr", bs: "hr", sr: "hr" };

/** ISO 3166 country -> locale, used only when Accept-Language gives nothing usable. */
const COUNTRY: Record<string, Locale> = {
  IT: "it",
  SM: "it",
  VA: "it",
  DE: "de",
  AT: "de",
  LI: "de",
  FR: "fr",
  MC: "fr",
  LU: "fr",
  CN: "zh",
  TW: "zh",
  HK: "zh",
  MO: "zh",
  SG: "zh",
  JP: "ja",
  RU: "ru",
  BY: "ru",
  KZ: "ru",
  KG: "ru",
  ES: "es",
  MX: "es",
  AR: "es",
  CO: "es",
  CL: "es",
  PE: "es",
  VE: "es",
  EC: "es",
  GT: "es",
  CU: "es",
  BO: "es",
  DO: "es",
  HN: "es",
  PY: "es",
  SV: "es",
  NI: "es",
  CR: "es",
  PA: "es",
  UY: "es",
  SA: "ar",
  AE: "ar",
  EG: "ar",
  MA: "ar",
  DZ: "ar",
  TN: "ar",
  IQ: "ar",
  JO: "ar",
  LB: "ar",
  KW: "ar",
  QA: "ar",
  BH: "ar",
  OM: "ar",
  YE: "ar",
  LY: "ar",
  SY: "ar",
  SD: "ar",
  PH: "fil",
  FI: "fi",
  GR: "el",
  CY: "el",
  IN: "hi",
  NO: "nb",
  PL: "pl",
  HR: "hr",
  AL: "sq",
  XK: "sq",
  PT: "pt",
  BR: "pt",
  AO: "pt",
  MZ: "pt",
  RO: "ro",
  MD: "ro",
  SI: "sl",
  SK: "sk",
  UA: "uk",
};

export function normalizeLocale(tag: string | null | undefined): Locale | null {
  if (!tag || tag.length > 35) return null;
  const lower = tag.trim().toLowerCase().replace(/_/g, "-");
  if (SET.has(lower)) return lower as Locale;
  const primary = lower.split("-")[0] ?? "";
  if (SET.has(primary)) return primary as Locale;
  // Own keys only: "__proto__" or "constructor" must not reach Object.prototype.
  return Object.hasOwn(ALIASES, primary) ? (ALIASES[primary] ?? null) : null;
}

/** Parses Accept-Language with q-values; returns our locales in preference order. */
export function parseAcceptLanguage(header: string | null | undefined): Locale[] {
  if (!header) return [];
  const items = header
    .slice(0, 1024)
    .split(",")
    .slice(0, 30)
    .map((part, i) => {
      const [tag = "", ...params] = part.trim().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      const qv = q ? Number(q.slice(2)) : 1;
      return { tag, q: Number.isFinite(qv) ? qv : 0, i };
    })
    .filter((x) => x.q > 0 && x.tag !== "*")
    .sort((a, b) => b.q - a.q || a.i - b.i);
  const out: Locale[] = [];
  for (const { tag } of items) {
    const l = normalizeLocale(tag);
    if (l && !out.includes(l)) out.push(l);
  }
  return out;
}

export interface PickLocaleInput {
  cookie?: string | null;
  acceptLanguage?: string | null;
  country?: string | null;
}

export function pickLocale(input: PickLocaleInput): Locale {
  const fromCookie = normalizeLocale(input.cookie);
  if (fromCookie) return fromCookie;
  const fromHeader = parseAcceptLanguage(input.acceptLanguage)[0];
  if (fromHeader) return fromHeader;
  const c = input.country?.trim().toUpperCase();
  if (c && /^[A-Z]{2}$/.test(c) && COUNTRY[c]) return COUNTRY[c];
  return DEFAULT_LOCALE;
}

export function isRtl(locale: Locale): boolean {
  return RTL_LOCALES.includes(locale);
}
