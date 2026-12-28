import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { DemoWidget } from "@/components/demo-widget";
import { DeviceBenchmark } from "@/components/device-benchmark";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "playground" });
  return { title: t("title"), description: t("lead"), alternates: { canonical: `/${locale}/demo/` } };
}

export default async function DemoPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale);
  const t = await getTranslations("playground");
  return (
    <div className="wrap pb-24 pt-32">
      <div className="max-w-3xl">
        <h1 className="font-display text-[clamp(2.4rem,5vw,3.8rem)] leading-tight tracking-[-0.02em]">{t("title")}</h1>
        <p className="mt-5 text-lg leading-relaxed text-ink/85">{t("lead")}</p>
        <p className="mt-6 inline-flex rounded-full bg-copper-soft px-4 py-2 text-sm font-medium text-copper">
          {t("demoOnly")}
        </p>
      </div>
      <div className="mt-12 grid items-start gap-8 lg:grid-cols-2">
        <DemoWidget />
        <DeviceBenchmark />
      </div>
    </div>
  );
}
