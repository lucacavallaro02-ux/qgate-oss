import { test } from "node:test";
import assert from "node:assert/strict";
import { scryptSync } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { issueChallenge, leadingZeroBits, MEMORY_SALT, powHash } from "@qgate/protocol";

type Memory = {
  scrypt(password: string, salt: string, logN: number): Uint8Array;
  solve(challenge: string): { n: number; w: number };
};
// eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed test fixture path
const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
const ctx = vm.createContext({ atob });
vm.runInContext(`${src("core.js")}\n${src("memory.js")}\nthis.memory = qgateMemory(qgateCore());`, ctx);
const memory = (ctx as unknown as { memory: Memory }).memory;
const native = (p: string, s: string, logN: number) => scryptSync(p, s, 32, { N: 2 ** logN, r: 8, p: 1 });

test("browser scrypt matches OpenSSL for short, block-sized and long passwords", () => {
  for (const len of [1, 55, 56, 63, 64, 65, 240]) {
    for (const logN of [10, 11]) {
      const p = "a".repeat(len);
      assert.equal(
        Buffer.from(memory.scrypt(p, "salt", logN)).toString("hex"),
        native(p, "salt", logN).toString("hex"),
      );
    }
  }
});

test("solve finds the first memory nonce, then a hash gate bound to it", () => {
  const { challenge } = issueChallenge({
    hmacKey: new Uint8Array(32).fill(7),
    siteKey: "qgate",
    hostname: "example.com",
    difficulty: 8,
    memory: { ln: 10, k: 3 },
  });
  const { n, w } = memory.solve(challenge);
  for (let i = 0; i <= w; i++) {
    const bits = leadingZeroBits(native(`${challenge}:${i}`, MEMORY_SALT, 10));
    assert.equal(bits >= 3, i === w);
  }
  assert.ok(leadingZeroBits(powHash(`${challenge}:${w}`, String(n))) >= 8);
});
