"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Link } from "@/i18n/navigation";
import { IconClose, IconGithub, IconMenu } from "./icons";
import { LanguageSwitcher } from "./language-switcher";
import { Logo } from "./logo";
import { REPO_URL } from "@/lib/site";

export function SiteHeader() {
  const t = useTranslations("nav");
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    document.documentElement.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        menuButton.current?.focus();
      }
      if (e.key === "Tab" && panel.current) {
        const items = panel.current.querySelectorAll<HTMLElement>("a,button");
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    panel.current?.querySelector<HTMLElement>("a")?.focus();
    return () => {
      document.documentElement.style.overflow = "";
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const links = [
    { href: "/docs", label: t("docs") },
    { href: "/demo", label: t("demo") },
    { href: "/security", label: t("security") },
  ] as const;

  return (
    <header
      className={`fixed inset-x-0 top-0 z-40 transition-[background-color,box-shadow,backdrop-filter] duration-300 ${
        scrolled || open ? "bg-bone/85 shadow-[0_1px_0_var(--color-line)] backdrop-blur-xl" : "bg-transparent"
      }`}
    >
      <div className="wrap flex h-[4.25rem] items-center justify-between gap-3">
        <div className="flex items-center gap-10">
          <Link href="/" aria-label={t("home")} className="inline-flex min-h-11 items-center rounded-lg">
            <Logo />
          </Link>
          <nav aria-label={t("product")} className="hidden md:block">
            <ul className="flex items-center gap-1">
              {links.map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    className="rounded-full px-3.5 py-2 text-[0.95rem] text-ink/80 transition-colors hover:bg-sand hover:text-navy"
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <div className="flex items-center gap-1 sm:gap-2">
          <div className="hidden sm:block">
            <LanguageSwitcher />
          </div>
          <a href={REPO_URL} rel="noopener noreferrer" className="btn btn-primary px-4 sm:px-5">
            <IconGithub className="h-4 w-4" />
            {t("source")}
          </a>
          <button
            ref={menuButton}
            type="button"
            className="btn btn-ghost px-2.5 md:hidden"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? t("closeMenu") : t("openMenu")}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <IconClose /> : <IconMenu />}
          </button>
        </div>
      </div>

      {open && (
        <div
          ref={panel}
          id="mobile-menu"
          className="h-[calc(100dvh-4.25rem)] overflow-y-auto border-t border-line bg-bone md:hidden"
        >
          <nav aria-label={t("product")} className="wrap flex flex-col gap-1 py-6">
            {links.map((l, i) => (
              <Link
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                className="enter rounded-2xl px-2 py-3 font-display text-3xl text-navy"
                style={{ ["--i" as string]: i }}
              >
                {l.label}
              </Link>
            ))}

            <div className="mt-6">
              <LanguageSwitcher />
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
