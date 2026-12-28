import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LOCALES } from "../i18n/config";

type Dict = Record<string, Record<string, string>>;
const dir = join(__dirname, "..", "i18n", "messages");
// eslint-disable-next-line security/detect-non-literal-fs-filename -- locale files of this app
const load = (l: string): Dict => JSON.parse(readFileSync(join(dir, `${l}.json`), "utf8")) as Dict;
const en = load("en");
const flat = (d: Dict) =>
  Object.entries(d).flatMap(([ns, v]) => Object.entries(v).map(([k, s]) => [`${ns}.${k}`, s] as const));
const enFlat = new Map(flat(en));

/** Strings that may legitimately stay identical to English (codes, units, brand terms). */
const SAME_OK = new Set([
  "pq.stat1",
  "pq.stat2",
  "pq.stat3",
  "pq.stat4",
  "hero.cardSeconds",
  "hero.eyebrow",
  "demo.bits",
  "demo.ms",
  "demo.bytes",
  "demo.token",
  "how.edge",
  "nav.source",
  "nav.docs",
  "common.beta",
]);

/** v2 is free, has no accounts and does not replace reCAPTCHA: none of this may come back. */
const FORBIDDEN = [
  /\bpric(e|ing)\b/i,
  /\bsubscri/i,
  /\bstripe\b/i,
  /\bdashboard\b/i,
  /\bsign ?in\b/i,
  /\blog ?in\b/i,
  /replaces? (re)?captcha/i,
  /instead of (re)?captcha/i,
];

const placeholders = (s: string) =>
  [...s.matchAll(/\{(\w+)[},]/g)]
    .map((m) => m[1])
    .sort()
    .join(",");
const tags = (s: string) =>
  [...s.matchAll(/<(\w+)>/g)]
    .map((m) => m[1])
    .sort()
    .join(",");

describe("English source", () => {
  it("never promises accounts, prices or replacing reCAPTCHA", () => {
    const bad = [...enFlat].filter(([, v]) => FORBIDDEN.some((re) => re.test(v))).map(([k, v]) => `${k}: ${v}`);
    expect(bad).toEqual([]);
  });
  it("states that qGATE is not affiliated with Google", () => {
    expect(en.footer?.disclaimer).toMatch(/not affiliated with.*Google/i);
    expect(en.faq?.a4).toMatch(/trademark of Google LLC/);
  });
});

describe("i18n dictionaries", () => {
  for (const locale of LOCALES.filter((l) => l !== "en")) {
    describe(locale, () => {
      const d = load(locale);
      const m = new Map(flat(d));
      it("has exactly the English keys", () => {
        expect([...m.keys()].sort()).toEqual([...enFlat.keys()].sort());
      });
      it("keeps every placeholder and rich-text tag", () => {
        for (const [k, v] of enFlat) {
          expect(placeholders(m.get(k) ?? ""), `${locale} ${k}`).toBe(placeholders(v));
          expect(tags(m.get(k) ?? ""), `${locale} ${k}`).toBe(tags(v));
        }
      });
      it("has no string left in English by mistake", () => {
        const same = [...enFlat]
          .filter(([k, v]) => !SAME_OK.has(k) && /\s/.test(v.trim()) && v.length > 12 && m.get(k) === v)
          .map(([k]) => k);
        expect(same, `${locale}: untranslated`).toEqual([]);
      });
      it("keeps technical terms and the Google disclaimer", () => {
        expect(m.get("hero.lead")).toContain("ML-DSA-65");
        expect(m.get("docs.step3Body")).toContain("data-qgate");
        expect(m.get("docs.step3Body")).toContain("qgate-response");
        expect(m.get("docs.earlyBody")).toContain("qgate:ready");
        expect(m.get("docs.earlyBody")).toContain("qgate.execute(form)");
        expect(m.get("docs.earlyBody")).toContain("missing-input-response");
        expect(m.get("docs.earlyLoad")).toContain(`data-start="load"`);
        expect(m.get("footer.disclaimer")).toContain("Google LLC");
        expect(m.get("legal.terms3")).toContain("Google LLC");
      });
    });
  }
});
