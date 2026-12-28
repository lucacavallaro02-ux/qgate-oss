import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_LOCALE,
  LOCALES,
  RTL_LOCALES,
  isRtl,
  normalizeLocale,
  parseAcceptLanguage,
  pickLocale,
} from "../src/index.ts";

test("22 locales, English default, Arabic RTL", () => {
  assert.equal(LOCALES.length, 22);
  assert.equal(DEFAULT_LOCALE, "en");
  assert.deepEqual([...RTL_LOCALES], ["ar"]);
  assert.equal(isRtl("ar"), true);
  assert.equal(isRtl("it"), false);
});

test("locale negotiation: only exact members of LOCALES come out", () => {
  assert.equal(pickLocale({}), "en");
  assert.equal(pickLocale({ cookie: "it", acceptLanguage: "de" }), "it");
  assert.equal(pickLocale({ cookie: "<script>", acceptLanguage: "de-AT,de;q=0.9" }), "de");
  assert.equal(pickLocale({ acceptLanguage: "xx, ko;q=0.9, pt-BR;q=0.8" }), "pt");
  assert.equal(pickLocale({ acceptLanguage: "no-NO" }), "nb");
  assert.equal(pickLocale({ acceptLanguage: "tl" }), "fil");
  assert.equal(pickLocale({ acceptLanguage: "ko", country: "UA" }), "uk");
  assert.equal(pickLocale({ acceptLanguage: "ko", country: "KR" }), "en");
  assert.equal(pickLocale({ country: "../../" }), "en");
  assert.deepEqual(parseAcceptLanguage("fr;q=0.5, ja;q=0.9, *;q=0.1, ar;q=0"), ["ja", "fr"]);
  assert.equal(normalizeLocale("zh_Hant_TW"), "zh");
  assert.equal(normalizeLocale("x".repeat(100)), null);
  assert.equal(normalizeLocale("__proto__"), null);
  assert.equal(normalizeLocale("constructor"), null);
});
