import { test } from "node:test";
import assert from "node:assert/strict";
import { scryptSync } from "node:crypto";
import { b64url, leadingZeroBits, MEMORY_SALT, peekChallenge, powHash } from "@qgate/protocol";
import { createQgate } from "../src/index.ts";
import { newSigningKeyEntry } from "../src/keys.ts";
import { clock, HOST, human, req, SECRET } from "./helpers.ts";

const memory = { logN: 10, bits: 3 };
const options = { secret: SECRET, hostnames: [HOST], difficulty: 12, memory };

async function challengeFrom(q: ReturnType<typeof createQgate>, ip?: string): Promise<string> {
  const r = await q.challengeHandler(req(), ip ? { ip } : {});
  return ((await r.json()) as { challenge: string }).challenge;
}
const memoryOk = (c: string, w: number) =>
  leadingZeroBits(scryptSync(`${c}:${w}`, MEMORY_SALT, 32, { N: 1024, r: 8, p: 1 })) >= memory.bits;
/** First memory nonce whose scrypt check has the given outcome. */
function memoryNonce(c: string, valid = true): number {
  let w = 0;
  while (memoryOk(c, w) !== valid) w++;
  return w;
}
function gate(c: string, w: number): string {
  let n = 0;
  while (leadingZeroBits(powHash(`${c}:${w}`, String(n))) < 12) n++;
  return String(n);
}
const encode = (o: object) => b64url(new TextEncoder().encode(JSON.stringify(o)));

test("memory mode is off by default and leaves the challenge unchanged", async () => {
  const c = await challengeFrom(createQgate({ secret: SECRET, hostnames: [HOST] }));
  assert.equal(peekChallenge(c)?.m, undefined);
});

test("memory mode accepts a full solution once", async () => {
  const k = clock();
  const q = createQgate({ ...options, now: k.now });
  const c = await challengeFrom(q);
  const w = memoryNonce(c);
  k.t += 5000;
  const response = encode({ c, n: gate(c, w), w: String(w), s: human });
  const v = await q.verify(response);
  assert.deepEqual([v.success, v.score], [true, 0.9]);
  assert.deepEqual((await q.verify(response))["error-codes"], ["timeout-or-duplicate"]);
});

test("a response without the memory work is refused", async () => {
  const q = createQgate(options);
  const c = await challengeFrom(q);
  let n = 0;
  while (leadingZeroBits(powHash(c, String(n))) < 12) n++;
  assert.equal((await q.verify(encode({ c, n: String(n), s: human }))).success, false);
});

test("a wrong memory nonce is refused and costs the server one evaluation at most", async () => {
  const q = createQgate(options);
  const c = await challengeFrom(q);
  const bad = memoryNonce(c, false);
  assert.deepEqual((await q.verify(encode({ c, n: gate(c, bad), w: String(bad), s: human })))["error-codes"], [
    "insufficient-work",
  ]);
  // The challenge is spent, so the same one cannot make the server run scrypt again.
  const good = memoryNonce(c);
  assert.deepEqual((await q.verify(encode({ c, n: gate(c, good), w: String(good), s: human })))["error-codes"], [
    "timeout-or-duplicate",
  ]);
});

test("the hash gate is checked before scrypt and does not spend the challenge", async () => {
  const q = createQgate(options);
  const c = await challengeFrom(q);
  const w = memoryNonce(c);
  const good = gate(c, w);
  let n = 0;
  while (leadingZeroBits(powHash(`${c}:${w}`, String(n))) >= 12) n++;
  assert.deepEqual((await q.verify(encode({ c, n: String(n), w: String(w), s: human })))["error-codes"], [
    "insufficient-work",
  ]);
  assert.equal((await q.verify(encode({ c, n: good, w: String(w), s: human }))).success, true);
});

test("under load the memory work rises, not the hash gate", async () => {
  const q = createQgate({ ...options, now: clock().now });
  let last = "";
  for (let i = 0; i < 31; i++) last = await challengeFrom(q, "203.0.113.9");
  const p = peekChallenge(last);
  assert.deepEqual([p?.d, p?.m], [12, { ln: 10, k: 5 }]);
});

test("token mode checks the memory work too", async () => {
  const q = createQgate({ ...options, tokens: { signingKeys: [newSigningKeyEntry()] } });
  const answer = async (valid: boolean) => {
    const c = await challengeFrom(q);
    const w = memoryNonce(c, valid);
    const body = JSON.stringify({ challenge: c, nonce: gate(c, w), memoryNonce: String(w), signals: human });
    return (
      await q.answerHandler(
        req("/qgate/answer", { method: "POST", body, headers: { "content-type": "application/json" } }),
      )
    ).status;
  };
  assert.deepEqual([await answer(true), await answer(false)], [200, 400]);
});

test("out of range memory settings are refused at startup", () => {
  for (const bad of [
    { logN: 9, bits: 3 },
    { logN: 18, bits: 3 },
    { logN: 14, bits: 9 },
    { logN: 14.5, bits: 3 },
  ])
    assert.throws(() => createQgate({ ...options, memory: bad }), /memory/);
});
