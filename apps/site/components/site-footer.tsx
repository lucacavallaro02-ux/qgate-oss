import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ISSUES_URL, REPO_URL, SECURITY_URL } from "@/lib/site";
import { Logo } from "./logo";

type FooterLink = { href: string; label: string; external?: boolean };

export async function SiteFooter() {
  const t = await getTranslations("footer");
  const nav = await getTranslations("nav");
  const common = await getTranslations("common");
  const cols: { title: string; links: FooterLink[] }[] = [
    {
      title: t("product"),
      links: [
        { href: "/#how", label: nav("how") },
        { href: "/#open", label: t("project") },
        { href: "/demo", label: nav("demo") },
        { href: "/docs", label: t("install") },
      ],
    },
    {
      title: t("developers"),
      links: [
        { href: "/docs#verify", label: t("verify") },
        { href: REPO_URL, label: t("source"), external: true },
        { href: ISSUES_URL, label: t("issues"), external: true },
      ],
    },
    {
      title: t("security"),
      links: [
        { href: "/security", label: nav("security") },
        { href: SECURITY_URL, label: t("report"), external: true },
        { href: "/privacy", label: t("privacy") },
        { href: "/privacy#terms", label: t("terms") },
      ],
    },
  ];
  const cls = "inline-flex min-h-11 items-center text-sm text-muted transition-colors hover:text-navy";
  return (
    <footer className="border-t border-line bg-bone">
      <div className="wrap grid gap-12 py-16 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="max-w-xs">
          <div className="flex items-center gap-2">
            <Logo />
            <span className="rounded-full bg-copper-soft px-2 py-0.5 text-[0.7rem] font-semibold text-copper">
              {common("beta")}
            </span>
          </div>
          <p className="mt-4 text-sm leading-relaxed text-muted">{t("tagline")}</p>
        </div>
        {cols.map((c) => (
          <nav key={c.title} aria-label={c.title}>
            <h2 className="text-sm font-semibold text-ink">{c.title}</h2>
            <ul className="mt-4 space-y-1">
              {c.links.map((l) => (
                <li key={l.href}>
                  {l.external ? (
                    <a href={l.href} rel="noopener noreferrer" className={cls}>
                      {l.label}
                    </a>
                  ) : (
                    <Link href={l.href} className={cls}>
                      {l.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="wrap">
        <div className="flex flex-col gap-2 border-t border-line py-6 text-xs text-muted sm:flex-row sm:justify-between sm:gap-8">
          <div className="space-y-1">
            <p>{t("rights", { year: new Date().getFullYear() })}</p>
            <p>{t("disclaimer")}</p>
          </div>
          <p className="shrink-0" translate="no">
            ML-DSA-65 · FIPS 204
          </p>
        </div>
      </div>
    </footer>
  );
}
