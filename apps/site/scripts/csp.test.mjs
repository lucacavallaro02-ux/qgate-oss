import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hardenHtml, scanOrigins, run, buildCsp } from "./csp.mjs";

const SITE = "https://lucacavallaro02-ux.github.io";
const page = (body, head = "") =>
  `<!DOCTYPE html><html><head><meta charSet="utf-8"/>${head}<script src="/_next/a.js" async=""></script></head><body>${body}</body></html>`;
const sha = (s) => createHash("sha256").update(s, "utf8").digest("base64");

test("hashes inline scripts and injects CSP + referrer right after charset", () => {
  const inline = 'self.__next_f.push([1,"x"])';
  const { html, errors } = hardenHtml(page(`<script>${inline}</script>`));
  assert.deepEqual(errors, []);
  assert.match(html, /<meta charSet="utf-8"\/><meta data-qgate-csp http-equiv="Content-Security-Policy"/);
  assert.ok(html.includes(`'sha256-${sha(inline)}'`));
  assert.ok(html.includes('name="referrer" content="no-referrer"'));
  assert.ok(html.indexOf("Content-Security-Policy") < html.indexOf("<script"));
});

test("policy is strict", () => {
  const csp = buildCsp([]);
  for (const d of [
    "default-src 'none'",
    "script-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "worker-src 'self'",
    "connect-src 'self'",
  ])
    assert.ok(csp.includes(d), d);
  assert.ok(!csp.includes("unsafe-eval"));
  assert.ok(!/script-src[^;]*unsafe-inline/.test(csp));
  assert.ok(!csp.includes("blob:"));
});

test("idempotent: a second run gives the same output", () => {
  const once = hardenHtml(page("<script>a()</script>")).html;
  const twice = hardenHtml(once);
  assert.deepEqual(twice.errors, []);
  assert.equal(twice.html, once);
});

test("JSON and JSON-LD scripts are not hashed but allowed", () => {
  const { html, errors } = hardenHtml(
    page('<script type="application/ld+json">{"@context":"https://schema.org"}</script>'),
  );
  assert.deepEqual(errors, []);
  assert.match(html, /script-src 'self'; /);
});

for (const [name, body] of [
  ["external script", '<script src="https://cdn.example.com/x.js"></script>'],
  ["protocol-relative script", '<script src="//cdn.example.com/x.js"></script>'],
  ["inline handler", '<button onclick="x()">b</button>'],
  ["javascript: URL", '<a href="javascript:alert(1)">x</a>'],
  ["base tag", '<base href="https://evil.example/">'],
  ["iframe", '<iframe src="/x"></iframe>'],
  ["posting form", '<form method="post" action="/x"></form>'],
  ["external image", '<img src="https://tracker.example/p.gif">'],
  ["external font preload", '<link rel="preload" href="https://fonts.example/f.woff2">'],
  ["link to unknown site", '<a href="https://evil.example/">x</a>'],
  ["blank target without noopener", '<a href="https://github.com/x" target="_blank">x</a>'],
  ["hand-written CSP", '<meta http-equiv="Content-Security-Policy" content="default-src *">'],
]) {
  test(`rejects ${name}`, () => {
    assert.notDeepEqual(hardenHtml(page(body)).errors, []);
  });
}

test("allows GitHub repo link, site canonical and hreflang", () => {
  const head = `<link rel="canonical" href="${SITE}/qgate-oss/en/"/><link rel="alternate" hrefLang="it" href="${SITE}/qgate-oss/it/"/>`;
  const body =
    '<a href="https://github.com/lucacavallaro02-ux/qgate-oss" rel="noopener noreferrer" target="_blank">GitHub</a>';
  const r = hardenHtml(page(body, head), "x.html", { siteOrigin: SITE });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(scanOrigins(r.html, "x.html", SITE), []);
});

test("origin scan: blocks fetches in CSS/JS, allows namespaces and framework doc strings", () => {
  assert.notDeepEqual(scanOrigins("@font-face{src:url(https://fonts.gstatic.com/a.woff2)}", "a.css"), []);
  assert.notDeepEqual(scanOrigins('fetch("https://api.example.com/x")', "a.js"), []);
  assert.notDeepEqual(scanOrigins('fetch("https://github.com/x")', "a.js"), []);
  assert.deepEqual(scanOrigins('"http://www.w3.org/2000/svg";"https://react.dev/errors/418"', "a.js"), []);
  assert.notDeepEqual(scanOrigins('"https://react.dev/errors/418"', "a.html"), []);
});

test("run() over a directory: writes pages, flags source maps and .env", () => {
  const dir = mkdtempSync(join(tmpdir(), "csp-"));
  try {
    mkdirSync(join(dir, "en"));
    writeFileSync(join(dir, "en", "index.html"), page("<script>a()</script>"));
    writeFileSync(join(dir, "app.js"), "console.log(1)");
    let r = run(dir, { siteOrigin: SITE });
    assert.deepEqual(r.errors, []);
    assert.equal(r.pages, 1);
    assert.match(readFileSync(join(dir, "en", "index.html"), "utf8"), /Content-Security-Policy/);
    writeFileSync(join(dir, "app.js.map"), "{}");
    writeFileSync(join(dir, ".env"), "X=1");
    r = run(dir, { check: true, siteOrigin: SITE });
    assert.equal(r.errors.length, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("origin scan: dotless feature-test hosts pass in JS, userinfo tricks and ports do not", () => {
  assert.deepEqual(scanOrigins('new URL("https://a");new URL("http://n/b")', "a.js"), []);
  assert.notDeepEqual(scanOrigins('fetch("https://a@evil.example/x")', "a.js"), []);
  assert.deepEqual(scanOrigins('new URL("https://a@b")', "a.js"), []);
  assert.notDeepEqual(scanOrigins('fetch("https://evil:8080/")', "a.js"), []);
  assert.notDeepEqual(scanOrigins('fetch("https://a.b/")', "a.js"), []);
});

test("origin scan: only the site owner's repos in JS; CSS comments ignored, CSS urls not", () => {
  assert.deepEqual(scanOrigins('"https://github.com/lucacavallaro02-ux/qgate-oss"', "a.js", SITE), []);
  assert.notDeepEqual(scanOrigins('"https://github.com/someoneelse/x"', "a.js", SITE), []);
  assert.notDeepEqual(scanOrigins('"https://github.com/lucacavallaro02-ux.evil/x"', "a.js", SITE), []);
  assert.deepEqual(scanOrigins("/*! tailwindcss | https://tailwindcss.com */a{}", "a.css"), []);
  assert.notDeepEqual(scanOrigins("/* x */a{background:url(https://t.example/p.png)}", "a.css"), []);
});
