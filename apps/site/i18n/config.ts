import { DEFAULT_LOCALE, LOCALES, RTL_LOCALES, type Locale } from "@qgate/security";

export { LOCALES, DEFAULT_LOCALE, RTL_LOCALES };
export type { Locale };

/** Where the visitor's language choice is remembered (no cookie: nothing is sent anywhere). */
export const LOCALE_STORAGE_KEY = "qgate.locale";
export const LOCALE_NAMES: Record<Locale, string> = {
  en: "English",
  it: "Italiano",
  de: "Deutsch",
  fr: "Français",
  zh: "中文",
  ja: "日本語",
  ru: "Русский",
  es: "Español",
  ar: "العربية",
  fil: "Filipino",
  fi: "Suomi",
  el: "Ελληνικά",
  hi: "हिन्दी",
  nb: "Norsk",
  pl: "Polski",
  hr: "Hrvatski",
  sq: "Shqip",
  pt: "Português",
  ro: "Română",
  sl: "Slovenščina",
  sk: "Slovenčina",
  uk: "Українська",
};

/** BCP 47 tags for hreflang and Intl formatting. */
export const LOCALE_TAGS: Record<Locale, string> = {
  en: "en",
  it: "it",
  de: "de",
  fr: "fr",
  zh: "zh-Hans",
  ja: "ja",
  ru: "ru",
  es: "es",
  ar: "ar",
  fil: "fil",
  fi: "fi",
  el: "el",
  hi: "hi",
  nb: "nb",
  pl: "pl",
  hr: "hr",
  sq: "sq",
  pt: "pt",
  ro: "ro",
  sl: "sl",
  sk: "sk",
  uk: "uk",
};

export function isLocale(value: string | undefined | null): value is Locale {
  return !!value && (LOCALES as readonly string[]).includes(value);
}

export function dirFor(locale: Locale): "rtl" | "ltr" {
  return RTL_LOCALES.includes(locale) ? "rtl" : "ltr";
}
