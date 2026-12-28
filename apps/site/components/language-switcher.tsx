"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { LOCALES, LOCALE_NAMES, LOCALE_STORAGE_KEY, type Locale } from "@/i18n/config";
import { usePathname, useRouter } from "@/i18n/navigation";
import { BASE_PATH } from "@/lib/site";
import { IconCheck, IconGlobe } from "./icons";

export function LanguageSwitcher({ compact = false, tone = "light" }: { compact?: boolean; tone?: "light" | "dark" }) {
  const t = useTranslations("common");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [, startTransition] = useTransition();
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    root.current?.querySelector<HTMLAnchorElement>('[aria-current="true"]')?.focus();
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function choose(next: Locale) {
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      /* storage disabled: the choice still applies to this page */
    }
    setOpen(false);
    startTransition(() => router.replace(pathname, { locale: next }));
  }

  const dark = tone === "dark";
  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        className={`btn btn-ghost gap-1.5 px-3 ${dark ? "text-paper hover:bg-white/10" : ""}`}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`${t("chooseLanguage")}: ${LOCALE_NAMES[locale]}`}
        onClick={() => setOpen((v) => !v)}
      >
        <IconGlobe className="h-[18px] w-[18px]" />
        {!compact && (
          <span className="text-sm font-medium" translate="no">
            {locale.toUpperCase()}
          </span>
        )}
      </button>
      {open && (
        <div
          id={panelId}
          className="absolute end-0 top-[calc(100%+0.5rem)] z-50 w-[min(92vw,30rem)] rounded-[1.25rem] border border-line bg-paper p-2 shadow-[var(--shadow-lift)]"
          style={{ animation: "enter 0.28s var(--ease-out-soft) both" }}
        >
          <p className="px-3 pb-2 pt-1 text-xs font-semibold uppercase tracking-wider text-muted">{t("language")}</p>
          <ul className="grid grid-cols-2 gap-0.5 sm:grid-cols-3" translate="no">
            {LOCALES.map((l) => (
              <li key={l}>
                <a
                  href={`${BASE_PATH}/${l}/`}
                  lang={l}
                  hrefLang={l}
                  aria-current={l === locale ? "true" : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    choose(l);
                  }}
                  className={`flex min-h-11 items-center justify-between gap-2 rounded-xl px-3 text-sm transition-colors hover:bg-sand ${l === locale ? "font-semibold text-navy" : "text-ink"}`}
                >
                  {LOCALE_NAMES[l]}
                  {l === locale && <IconCheck className="h-4 w-4 text-copper" />}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
