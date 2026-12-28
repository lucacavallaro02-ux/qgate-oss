import type { MetadataRoute } from "next";
import { BASE_PATH } from "@/lib/site";
import { SITE_URL } from "@/lib/site-url";

export const dynamic = "force-static";

/**
 * Crawling is allowed only when QGATE_INDEXABLE=1. Note: on a GitHub Pages project site this file sits
 * under /<repo>/ where crawlers don't read it; the robots <meta> in every page does the real work.
 */
export default function robots(): MetadataRoute.Robots {
  const base = `${SITE_URL.replace(/\/+$/, "")}${BASE_PATH}`;
  const indexable = process.env.QGATE_INDEXABLE === "1";
  return {
    rules: indexable ? { userAgent: "*", allow: "/" } : { userAgent: "*", disallow: "/" },
    sitemap: `${base}/sitemap.xml`,
  };
}
