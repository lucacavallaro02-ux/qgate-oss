import type { MetadataRoute } from "next";
import { LOCALES, LOCALE_TAGS } from "@/i18n/config";
import { BASE_PATH } from "@/lib/site";
import { SITE_URL } from "@/lib/site-url";

export const dynamic = "force-static";

/** Every page of the static site. Each URL lists its 22 language versions + x-default. */
const PAGES = ["/", "/docs/", "/demo/", "/security/", "/privacy/"] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  const base = `${SITE_URL.replace(/\/+$/, "")}${BASE_PATH}`;
  const url = (locale: string, page: string) => `${base}/${locale}${page}`;
  return PAGES.flatMap((page) => {
    const languages = Object.fromEntries([
      ...LOCALES.map((l) => [LOCALE_TAGS[l], url(l, page)]),
      ["x-default", url("en", page)],
    ]);
    return LOCALES.map((l) => ({
      url: url(l, page),
      changeFrequency: page === "/" ? ("weekly" as const) : ("monthly" as const),
      priority: page === "/" ? 1 : page === "/docs/" ? 0.8 : 0.5,
      alternates: { languages },
    }));
  });
}
