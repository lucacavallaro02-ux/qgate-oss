"use client";

import { useEffect } from "react";
import { LOCALE_STORAGE_KEY } from "@/i18n/config";
import { pickLocale } from "@qgate/security";
import { BASE_PATH } from "@/lib/site";

/** "/" on a static host: the saved choice, else the browser's languages, else English. */
export function LocaleRedirect() {
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    } catch {
      /* storage disabled */
    }
    const locale = pickLocale({
      cookie: saved ?? undefined,
      acceptLanguage: (navigator.languages?.length ? navigator.languages : [navigator.language]).join(","),
    });
    window.location.replace(`${BASE_PATH}/${locale}/`);
  }, []);
  return null;
}
