import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { IconShield } from "@/components/icons";
import { SECURITY_URL } from "@/lib/site";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "security" });
  return { title: t("title"), description: t("lead"), alternates: { canonical: `/${locale}/security/` } };
}

export default async function SecurityPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale);
  const t = await getTranslations("security");
  return (
    <article className="wrap max-w-3xl pb-24 pt-32">
      <IconShield className="h-8 w-8 text-copper" />
      <h1 className="mt-6 font-display text-[clamp(2.4rem,5vw,3.8rem)] leading-tight tracking-[-0.02em]">
        {t("title")}
      </h1>
      <p className="mt-5 text-lg leading-relaxed text-ink/85">{t("lead")}</p>
      <div className="mt-14 space-y-10">
        {[1, 2, 3, 4, 5].map((n) => (
          <section key={n} id={`s${n}`} className="scroll-mt-28">
            <h2 className="text-2xl font-semibold">{t(`s${n}Title` as "s1Title")}</h2>
            <p className="mt-3 leading-relaxed text-ink/85">{t(`s${n}` as "s1")}</p>
            {n === 4 && (
              <a href={SECURITY_URL} rel="noopener noreferrer" className="btn btn-primary mt-5">
                {t("report")}
              </a>
            )}
          </section>
        ))}
      </div>
    </article>
  );
}
