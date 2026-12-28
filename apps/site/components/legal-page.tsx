import { getFormatter, getTranslations } from "next-intl/server";

/** Privacy and terms of the static site, on one page (the site has no other legal surface). */
export async function LegalPage() {
  const t = await getTranslations("legal");
  const f = await getFormatter();
  return (
    <article className="wrap max-w-3xl pb-24 pt-32">
      <h1 className="font-display text-[clamp(2.4rem,5vw,3.8rem)] leading-tight tracking-[-0.02em]">{t("title")}</h1>
      <p className="mt-4 text-sm text-muted">
        {t("updated", { date: f.dateTime(new Date("2026-12-28T12:00:00Z"), { dateStyle: "long" }) })}
      </p>
      <p className="mt-6 rounded-2xl bg-copper-soft px-4 py-3 text-sm text-copper">{t("draft")}</p>
      {(["privacy", "terms"] as const).map((kind) => (
        <section key={kind} id={kind} className="mt-14 scroll-mt-28">
          <h2 className="font-display text-3xl tracking-[-0.01em]">
            {t(kind === "privacy" ? "privacyTitle" : "termsTitle")}
          </h2>
          <div className="mt-8 space-y-10">
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n}>
                <h3 className="text-xl font-semibold">{t(`${kind}${n}Title` as "privacy1Title")}</h3>
                <p className="mt-3 leading-relaxed text-ink/85">{t(`${kind}${n}` as "privacy1")}</p>
              </div>
            ))}
          </div>
        </section>
      ))}
    </article>
  );
}
