import { test } from "node:test";
import assert from "node:assert/strict";
import { generateSigningKey, issuePassToken, verifyPassToken } from "../src/index.ts";

const key = generateSigningKey("2026-12");
const publicKeys = { [key.kid]: key.publicKey };
const now = 1_800_000_000;

test("issued token verifies and carries claims", () => {
  const token = issuePassToken({ key, siteKey: "qgpk_a", hostname: "shop.example", score: 0.9, action: "login", now });
  const r = verifyPassToken({ token, publicKeys, expectedSiteKey: "qgpk_a", now: now + 10 });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.header.alg, "ML-DSA-65");
    assert.equal(r.payload.hn, "shop.example");
    assert.equal(r.payload.act, "login");
    assert.equal(r.payload.sc, 0.9);
  }
});

test("rejects tampered payload, wrong key, expiry, wrong site", () => {
  const token = issuePassToken({ key, siteKey: "qgpk_a", hostname: "shop.example", score: 0.3, now });
  const [p, h, body, sig] = token.split(".");
  const claims = JSON.parse(Buffer.from(body ?? "", "base64url").toString());
  claims.sc = 1;
  const tampered = [p, h, Buffer.from(JSON.stringify(claims)).toString("base64url"), sig].join(".");
  assert.deepEqual(verifyPassToken({ token: tampered, publicKeys, now }), { ok: false, error: "bad-signature" });

  const other = generateSigningKey("2026-12");
  assert.deepEqual(verifyPassToken({ token, publicKeys: { [other.kid]: other.publicKey }, now }), {
    ok: false,
    error: "bad-signature",
  });
  assert.deepEqual(verifyPassToken({ token, publicKeys: { "2027-01": key.publicKey }, now }), {
    ok: false,
    error: "unknown-key",
  });
  assert.deepEqual(verifyPassToken({ token, publicKeys: { ["__proto__"]: key.publicKey }, now }), {
    ok: false,
    error: "unknown-key",
  });
  assert.deepEqual(verifyPassToken({ token, publicKeys, now: now + 200 }), { ok: false, error: "expired" });
  assert.deepEqual(verifyPassToken({ token, publicKeys, now: now - 60 }), { ok: false, error: "not-yet-valid" });
  assert.deepEqual(verifyPassToken({ token, publicKeys, expectedSiteKey: "qgpk_b", now }), {
    ok: false,
    error: "wrong-site",
  });
  assert.deepEqual(verifyPassToken({ token: "qg1.x.y", publicKeys, now }), { ok: false, error: "malformed" });
});

test("rejects algorithm substitution", () => {
  const token = issuePassToken({ key, siteKey: "qgpk_a", hostname: "h", score: 1, now });
  const [p, , body, sig] = token.split(".");
  const h = Buffer.from(JSON.stringify({ alg: "none", kid: key.kid })).toString("base64url");
  assert.deepEqual(verifyPassToken({ token: [p, h, body, sig].join("."), publicKeys, now }), {
    ok: false,
    error: "unsupported-alg",
  });
});

test("rejects out-of-range scores", () => {
  assert.throws(() => issuePassToken({ key, siteKey: "s", hostname: "h", score: 1.5 }));
  assert.throws(() => issuePassToken({ key, siteKey: "s", hostname: "h", score: Number.NaN }));
});
