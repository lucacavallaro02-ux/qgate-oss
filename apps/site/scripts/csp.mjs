#!/usr/bin/env node
// Post-build hardening for the static site (GitHub Pages cannot send response headers).
//
// For every HTML file in the export directory:
//   1. hashes every inline executable <script> (sha256) and injects, right after <meta charset>,
//      a strict <meta http-equiv="Content-Security-Policy"> and <meta name="referrer" content="no-referrer">;
//   2. fails the build on anything the CSP would block or that a static site must not ship:
//      inline event handlers, javascript: URLs, <base>, <iframe>/<object>/<embed>, external
//      scripts/styles/fonts/images, forms that post, source maps, .env files.
// Then it scans every text file (html, js, css, json, xml, txt, webmanifest) for origins that are
// not this site. Only plain links (<a href>) to ALLOWED_LINK_ORIGINS and well-known non-fetched
// identifiers (XML namespaces, schema.org, framework error-doc strings inside JS) are accepted.
//
// Usage: node scripts/csp.mjs [outDir=out] [--check]   (--check: verify only, write nothing)
// Env:   QGATE_SITE_ORIGIN (e.g. https://lucacavallaro02-ux.github.io), allowed in canonical/hreflang/sitemap.

import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join, relative, extname } from "node:path";

export const ALLOWED_LINK_ORIGINS = ["https://github.com"];
// Strings that are identifiers, never requested by the browser.
const NON_FETCHED = [
  /^http:\/\/www\.w3\.org\//,
  /^https?:\/\/schema\.org(\/|$)/,
  /^http:\/\/www\.sitemaps\.org\/schemas\//,
];
// Inside JS bundles only: documentation URLs embedded in framework error messages.
const JS_DOC_STRINGS = [
  /^https:\/\/react\.dev\//,
  /^https:\/\/reactjs\.org\//,
  /^https:\/\/nextjs\.org\//,
  /^https:\/\/github\.com\/zloirock\/core-js(\/|$)/,
];

const TEXT_EXT = new Set([".html", ".js", ".mjs", ".css", ".json", ".xml", ".txt", ".webmanifest", ".svg"]);
const EXEC_TYPES = new Set(["", "text/javascript", "application/javascript", "module"]);

export function buildCsp(scriptHashes, { workerBlob = false } = {}) {
  const hashes = [...new Set(scriptHashes)].sort().map((h) => `'sha256-${h}'`);
  return [
    "default-src 'none'",
    `script-src 'self'${hashes.length ? " " + hashes.join(" ") : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    `worker-src 'self'${workerBlob ? " blob:" : ""}`,
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
}

const attr = (tag, name) => {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return m ? (m[2] ?? m[3] ?? m[4] ?? "") : null;
};

/** Hash inline scripts and inject the meta tags. Returns { html, errors }. */
export function hardenHtml(html, file = "<html>", opts = {}) {
  const errors = [];
  const fail = (msg) => errors.push(`${file}: ${msg}`);

  // Drop meta tags from a previous run (idempotent) and refuse any CSP/referrer meta written by hand.
  html = html.replace(/<meta data-qgate-csp[^>]*>/gi, "");
  if (/<meta[^>]+http-equiv\s*=\s*["']?content-security-policy/i.test(html)) fail("hand-written CSP meta tag");
  if (/<meta[^>]+name\s*=\s*["']?referrer/i.test(html)) fail("hand-written referrer meta tag");

  const hashes = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    const tag = `<script${m[1]}>`;
    const src = attr(tag, "src");
    const type = (attr(tag, "type") ?? "").trim().toLowerCase();
    if (src !== null) {
      if (!isSelfUrl(src)) fail(`external script ${src}`);
      if (m[2].trim() !== "") fail("script with both src and inline body");
      continue;
    }
    if (EXEC_TYPES.has(type)) hashes.push(createHash("sha256").update(m[2], "utf8").digest("base64"));
    else if (type !== "application/json" && type !== "application/ld+json") fail(`inline script of type ${type}`);
  }

  // Things the CSP blocks (would break silently) or that a static site must not contain.
  for (const m of html.matchAll(/<[a-z][^>]*\s(on[a-z]+)\s*=/gi)) fail(`inline event handler ${m[1]}`);
  if (/(href|src|action|formaction)\s*=\s*["']?\s*javascript:/i.test(html)) fail("javascript: URL");
  if (/<base\b/i.test(html)) fail("<base> tag");
  for (const t of ["iframe", "object", "embed", "frame"]) if (new RegExp(`<${t}\\b`, "i").test(html)) fail(`<${t}>`);
  for (const m of html.matchAll(/<form\b[^>]*>/gi)) {
    const method = (attr(m[0], "method") ?? "get").toLowerCase();
    if (method !== "get" || attr(m[0], "action") !== null) fail("form that submits somewhere");
  }
  for (const m of html.matchAll(/<(link|img|source|video|audio|track|use|image)\b[^>]*>/gi)) {
    const tagName = m[1].toLowerCase();
    const rel = (attr(m[0], "rel") ?? "").toLowerCase();
    for (const a of ["src", "href", "srcset", "xlink:href", "poster"]) {
      const v = attr(m[0], a);
      if (v === null) continue;
      // <link rel="canonical|alternate"> point at the site's own pages: allowed for the site origin.
      const linkOnly = tagName === "link" && /\b(canonical|alternate)\b/.test(rel);
      for (const u of v.split(",").map((s) => s.trim().split(/\s+/)[0] ?? "")) {
        if (!u) continue;
        if (!isSelfUrl(u) && !(linkOnly && isSiteOrigin(u, opts.siteOrigin))) fail(`external ${tagName} ${a}=${u}`);
      }
    }
  }
  for (const m of html.matchAll(/<a\b[^>]*>/gi)) {
    const href = attr(m[0], "href");
    if (href && /^https?:\/\//i.test(href) && !isAllowedLink(href, opts.siteOrigin)) fail(`link to ${href}`);
    if (attr(m[0], "target") === "_blank" && !/noopener/i.test(attr(m[0], "rel") ?? ""))
      fail(`target=_blank without rel=noopener: ${href}`);
  }

  const meta =
    `<meta data-qgate-csp http-equiv="Content-Security-Policy" content="${buildCsp(hashes, opts)}">` +
    `<meta data-qgate-csp name="referrer" content="no-referrer">`;
  const charset = /<meta\s+charset\s*=\s*["']?utf-8["']?\s*\/?>/i.exec(html);
  const head = /<head\b[^>]*>/i.exec(html);
  if (charset && head && charset.index > head.index) {
    const at = charset.index + charset[0].length;
    html = html.slice(0, at) + meta + html.slice(at);
  } else if (head) {
    const at = head.index + head[0].length;
    html = html.slice(0, at) + meta + html.slice(at);
  } else fail("no <head>");

  // The CSP meta must come before any script or stylesheet, or those load unprotected.
  const metaAt = html.indexOf("<meta data-qgate-csp");
  const firstRes = html.search(/<(script|link)\b/i);
  if (firstRes !== -1 && firstRes < metaAt) fail("a script or link precedes the CSP meta tag");
  return { html, errors };
}

function isSelfUrl(u) {
  if (/^(data:image\/|#)/i.test(u)) return true;
  if (/^[a-z][a-z0-9+.-]*:/i.test(u) || u.startsWith("//")) return false; // any scheme or protocol-relative
  return true; // relative or root-relative
}
function isSiteOrigin(u, siteOrigin) {
  if (!siteOrigin) return false;
  try {
    return new URL(u).origin === new URL(siteOrigin).origin;
  } catch {
    return false;
  }
}
function isOwnRepo(u, siteOrigin) {
  const owner = siteOrigin ? /^https:\/\/([a-z0-9-]+)\.github\.io\/?$/i.exec(siteOrigin)?.[1] : null;
  if (!owner) return false;
  return u.toLowerCase().startsWith(`https://github.com/${owner.toLowerCase()}/`);
}
/** "https://a", "http://n/x", "https://a@b": no dot, port or extra "@" in the authority, so not a public host. */
function isDotlessHost(u) {
  const rest = u.slice(u.indexOf("://") + 3);
  const authority = rest.split(/[/?#]/, 1)[0] ?? "";
  const parts = authority.split("@");
  return parts.length <= 2 && parts.every((p) => p !== "" && !/[.:]/.test(p));
}
function isAllowedLink(u, siteOrigin) {
  try {
    const o = new URL(u).origin;
    return ALLOWED_LINK_ORIGINS.includes(o) || isSiteOrigin(u, siteOrigin);
  } catch {
    return false;
  }
}

/** Origins in any text file that are not allowed. Returns error strings. */
export function scanOrigins(text, file, siteOrigin) {
  const errors = [];
  const isJs = /\.(m?js)$/.test(file);
  const isHtml = file.endsWith(".html");
  // In HTML, links already checked by hardenHtml: remove <a ...> tags and canonical/alternate links first.
  const isCss = file.endsWith(".css");
  let body = text;
  // Licence banners (/*! tailwindcss … | https://tailwindcss.com */) are comments, never fetched.
  if (isCss) body = body.replace(/\/\*[\s\S]*?\*\//g, "");
  if (isHtml) body = body.replace(/<a\b[^>]*>/gi, "").replace(/<link\b[^>]*\b(canonical|alternate)\b[^>]*>/gi, "");
  for (const m of body.matchAll(/\b(?:https?|wss?|ftp):\/\/[^\s"'`<>)\\]+/gi)) {
    const u = m[0];
    if (NON_FETCHED.some((r) => r.test(u))) continue;
    if (isJs && JS_DOC_STRINGS.some((r) => r.test(u))) continue;
    // Bundled feature tests (core-js URL polyfill, Next's router) use dotless hosts such as
    // "https://a" or "http://n": not a public origin, so nothing could ever be fetched from them.
    // Userinfo only before another dotless host ("https://a@b", core-js): "https://a@evil.example" stays an error.
    if (isJs && isDotlessHost(u)) continue;
    if (isSiteOrigin(u, siteOrigin)) continue;
    // A github.com repo URL may appear as text (e.g. in JSON-LD "codeRepository" or a copy snippet).
    if (/^https:\/\/github\.com\//.test(u) && !isJs) continue;
    // In JS only the site owner's own repositories (https://<owner>.github.io -> github.com/<owner>/):
    // React renders the header/footer repository links from the bundle, and the widget files carry
    // the repository in their licence header. connect-src 'self' still blocks any fetch.
    if (isJs && isOwnRepo(u, siteOrigin)) continue;
    errors.push(`${file}: non-self origin ${u}`);
  }
  return errors;
}

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

export function run(outDir, { check = false, siteOrigin = process.env.QGATE_SITE_ORIGIN, workerBlob = false } = {}) {
  const errors = [];
  let pages = 0;
  for (const p of walk(outDir)) {
    const rel = relative(outDir, p);
    const ext = extname(p).toLowerCase();
    if (ext === ".map") errors.push(`${rel}: source map in the export`);
    if (/(^|\/)\.env/.test(rel) || /(^|\/)\.git(\/|$)/.test(rel)) errors.push(`${rel}: must not be published`);
    if (!TEXT_EXT.has(ext)) continue;
    let text = readFileSync(p, "utf8");
    if (ext === ".html") {
      const r = hardenHtml(text, rel, { siteOrigin, workerBlob });
      errors.push(...r.errors);
      if (!check) writeFileSync(p, r.html);
      text = r.html;
      pages++;
    }
    if (/sourceMappingURL=/.test(text) && ext !== ".html") errors.push(`${rel}: sourceMappingURL reference`);
    errors.push(...scanOrigins(text, rel, siteOrigin));
  }
  return { pages, errors };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const outDir = args.find((a) => !a.startsWith("--")) ?? "out";
  const { pages, errors } = run(outDir, {
    check: args.includes("--check"),
    workerBlob: args.includes("--worker-blob"),
  });
  if (errors.length) {
    console.error(`csp: ${errors.length} problem(s):\n` + errors.map((e) => "  " + e).join("\n"));
    process.exit(1);
  }
  if (pages === 0) {
    console.error(`csp: no HTML files in ${outDir}`);
    process.exit(1);
  }
  console.log(`csp: ${pages} page(s) hardened, no external origins`);
}
