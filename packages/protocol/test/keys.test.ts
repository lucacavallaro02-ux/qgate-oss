import { test } from "node:test";
import assert from "node:assert/strict";
import { checkSecretKey, generateSiteKeys } from "../src/index.ts";

test("site keys have the expected shape and the secret hash checks", () => {
  const k = generateSiteKeys();
  assert.match(k.siteKey, /^qgpk_[A-Za-z0-9_-]{24}$/);
  assert.match(k.secretKey, /^qgsk_[A-Za-z0-9_-]{43}$/);
  assert.equal(checkSecretKey(k.secretKey, k.secretKeyHash), true);
  assert.equal(checkSecretKey(k.secretKey + "x", k.secretKeyHash), false);
  assert.equal(checkSecretKey(k.secretKey, "not base64!"), false);
});
