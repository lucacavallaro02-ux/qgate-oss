import { test } from "node:test";
import assert from "node:assert/strict";
import { issueChallenge, leadingZeroBits, solveChallenge, verifySolution } from "../src/index.ts";

const hmacKey = new Uint8Array(32).fill(7);
const base = { hmacKey, siteKey: "qgpk_test", hostname: "example.com" };

test("leadingZeroBits", () => {
  assert.equal(leadingZeroBits(new Uint8Array([0x00, 0x0f])), 12);
  assert.equal(leadingZeroBits(new Uint8Array([0x80])), 0);
  assert.equal(leadingZeroBits(new Uint8Array([0, 0])), 16);
});

test("a solved challenge verifies", () => {
  const { challenge } = issueChallenge({ ...base, difficulty: 10 });
  const nonce = solveChallenge(challenge);
  const r = verifySolution({
    hmacKey,
    challenge,
    nonce,
    expectedSiteKey: "qgpk_test",
    expectedHostname: "example.com",
  });
  assert.equal(r.ok, true);
});

test("rejects insufficient work, tampering, expiry, wrong site and hostname", () => {
  const now = 1_800_000_000;
  const { challenge } = issueChallenge({ ...base, difficulty: 12, now });
  const nonce = solveChallenge(challenge);
  const v = (o: Partial<Parameters<typeof verifySolution>[0]>) =>
    verifySolution({
      hmacKey,
      challenge,
      nonce,
      expectedSiteKey: "qgpk_test",
      expectedHostname: "example.com",
      now,
      ...o,
    });

  assert.deepEqual(v({}).ok, true);
  // Find a nonce that does NOT satisfy the difficulty.
  let bad = 0;
  while (v({ nonce: String(bad) }).ok) bad++;
  assert.deepEqual(v({ nonce: String(bad) }), { ok: false, error: "insufficient-work" });
  assert.deepEqual(v({ now: now + 121 }), { ok: false, error: "expired" });
  assert.deepEqual(v({ expectedSiteKey: "qgpk_other" }), { ok: false, error: "wrong-site" });
  assert.deepEqual(v({ expectedHostname: "evil.com" }), { ok: false, error: "wrong-hostname" });
  assert.deepEqual(v({ hmacKey: new Uint8Array(32).fill(8) }), { ok: false, error: "bad-signature" });

  const [p, body, tag] = challenge.split(".");
  const forged = JSON.parse(Buffer.from(body ?? "", "base64url").toString());
  forged.d = 0;
  const forgedChallenge = `${p}.${Buffer.from(JSON.stringify(forged)).toString("base64url")}.${tag}`;
  assert.deepEqual(v({ challenge: forgedChallenge, nonce: "0" }), { ok: false, error: "bad-signature" });
  assert.deepEqual(v({ nonce: "abc" }), { ok: false, error: "malformed" });
  assert.deepEqual(v({ challenge: "garbage" }), { ok: false, error: "malformed" });
});

test("rejects weak keys and bad difficulty", () => {
  assert.throws(() => issueChallenge({ ...base, hmacKey: new Uint8Array(16), difficulty: 1 }));
  assert.throws(() => issueChallenge({ ...base, difficulty: 33 }));
  assert.throws(() => issueChallenge({ ...base, difficulty: 1.5 }));
});
