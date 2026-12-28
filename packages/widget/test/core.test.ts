import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { sha256 } from "@noble/hashes/sha2.js";
import { issueChallenge, leadingZeroBits, solveChallenge, verifySolution } from "@qgate/protocol";

type Core = {
  searcher(c: string): (d: number, from: number, count: number) => number;
  difficultyOf(c: string): number;
};
// eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed test fixture path
const code = readFileSync(new URL("../src/core.js", import.meta.url), "utf8");
const ctx = vm.createContext({ atob });
vm.runInContext(`${code}\nthis.core = qgateCore();`, ctx);
const core = (ctx as unknown as { core: Core }).core;
const hmacKey = new Uint8Array(32).map((_, i) => i * 7 + 1);

test("midstate search finds exactly the protocol's reference nonce (sequential from 0)", () => {
  for (let i = 0; i < 20; i++) {
    const { challenge } = issueChallenge({
      hmacKey,
      siteKey: "qgate",
      hostname: `h${i}.example.com`,
      difficulty: 10,
      action: "login",
    });
    assert.equal(core.difficultyOf(challenge), 10);
    const n = core.searcher(challenge)(10, 0, 1e7);
    assert.equal(String(n), solveChallenge(challenge));
    const v = verifySolution({
      hmacKey,
      challenge,
      nonce: String(n),
      expectedSiteKey: "qgate",
      expectedHostname: `h${i}.example.com`,
    });
    assert.equal(v.ok, true);
  }
});

test("leading zero bits match noble SHA-256 for every prefix length around block boundaries", () => {
  for (let len = 40; len < 200; len++) {
    const challenge = "qgc1." + "a".repeat(len);
    const s = core.searcher(challenge);
    for (const n of [0, 7, 99, 12345, 9_999_999, 1_234_567_890_123]) {
      const bits = leadingZeroBits(sha256(new TextEncoder().encode(`${challenge}:${n}`)));
      assert.equal(s(bits, n, 1), n, `len ${len} nonce ${n}: >= ${bits}`);
      assert.equal(s(bits + 1, n, 1), -1, `len ${len} nonce ${n}: not >= ${bits + 1}`);
    }
  }
});

test("difficultyOf refuses garbage", () => {
  assert.equal(core.difficultyOf("nope"), -1);
  assert.equal(core.difficultyOf("qgc1.e30.x"), -1);
});
