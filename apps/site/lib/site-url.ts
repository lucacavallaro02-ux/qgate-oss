// Build-time only (metadata, sitemap, robots): kept out of lib/site.ts so no client bundle carries it.
/** Public origin for canonical and hreflang links: QGATE_SITE_ORIGIN on Pages (set by the workflow). */
export const SITE_URL = (process.env.QGATE_SITE_ORIGIN ?? "http://localhost:3000").replace(/\/+$/, "");
