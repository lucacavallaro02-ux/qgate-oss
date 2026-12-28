import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { LOCALES, LOCALE_TAGS, dirFor, isLocale, type Locale } from "@/i18n/config";
import { arabic, devanagari, geist, geistMono, display } from "@/lib/fonts";
import { BASE_PATH } from "@/lib/site";
import { SITE_URL } from "@/lib/site-url";
import "../globals.css";

// Every locale is prerendered: the site is a static export.
export const generateStaticParams = () => LOCALES.map((locale) => ({ locale }));
export const dynamicParams = false;

export const viewport: Viewport = {
  themeColor: "#f5f1e8",
  colorScheme: "light",
};

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: "meta" });
  const languages = Object.fromEntries(LOCALES.map((l) => [LOCALE_TAGS[l], `/${l}/`]));
  return {
    metadataBase: new URL(`${SITE_URL}${BASE_PATH}/`),
    title: { default: t("title"), template: `%s · qGATE` },
    description: t("description"),
    alternates: { canonical: `/${locale}/`, languages: { ...languages, "x-default": "/en/" } },
    openGraph: {
      type: "website",
      siteName: "qGATE",
      title: t("title"),
      description: t("description"),
      locale: LOCALE_TAGS[locale],
    },
    twitter: { card: "summary_large_image", title: t("title"), description: t("description") },
    robots: process.env.QGATE_INDEXABLE === "1" ? undefined : { index: false, follow: false },
  };
}

function scriptFont(locale: Locale) {
  if (locale === "ar") return arabic.variable;
  if (locale === "hi") return devanagari.variable;
  return "";
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "common" });
  // Pass locale and messages explicitly: inheriting them can fall back to the default locale.
  const messages = await getMessages({ locale });

  return (
    <html
      lang={LOCALE_TAGS[locale]}
      dir={dirFor(locale)}
      className={`${geist.variable} ${geistMono.variable} ${display.variable} ${scriptFont(locale)}`}
    >
      <body>
        <a href="#main" className="skip-link">
          {t("skip")}
        </a>
        <NextIntlClientProvider locale={locale} messages={messages}>
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
