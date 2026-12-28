import { test } from "node:test";
import assert from "node:assert/strict";
import { solveChallenge } from "@qgate/protocol";
import { createQgate, createTokenVerifier, memoryStore } from "../src/index.ts";
import { generateSecret, newSigningKeyEntry, publicKeysJson, parseSigningKeys } from "../src/keys.ts";
import { HOST, SECRET, clock, human, req } from "./helpers.ts";

const signing = JSON.stringify([newSigningKeyEntry("k1")]);

function setup() {
  const c = clock();
  const store = memoryStore({ now: c.now });
  const q = createQgate({
    secret: SECRET,
    hostnames: [HOST],
    difficulty: 12,
    now: c.now,
    store,
    tokens: { signingKeys: signing },
  });
  return { q, c, store };
}

async function answer(
  q: ReturnType<typeof createQgate>,
  c: { t: number },
  body?: Record<string, unknown>,
  headers: Record<string, string> = {},
) {
  const ch = (await (await q.challengeHandler(req("/qgate/challenge?action=login"))).json()) as { challenge: string };
  c.t += 3000;
  const r = await q.answerHandler(
    req("/qgate/answer", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body ?? { challenge: ch.challenge, nonce: solveChallenge(ch.challenge), signals: human }),
    }),
  );
  return { status: r.status, json: (await r.json()) as { token?: string; error?: string }, challenge: ch.challenge };
}

test("token mode: /answer returns an ML-DSA-65 qg1 token; verifyToken accepts it once", async () => {
  const { q, c } = setup();
  const a = await answer(q, c);
  assert.equal(a.status, 200);
  assert.match(a.json.token ?? "", /^qg1\./);
  assert.ok(!JSON.stringify(a.json).includes(SECRET));
  const v = await q.verifyToken(a.json.token, { action: "login" });
  assert.equal(v.success, true);
  assert.equal(v.hostname, HOST);
  assert.equal(v.action, "login");
  assert.deepEqual((await q.verifyToken(a.json.token))["error-codes"], ["timeout-or-duplicate"]);
});

test("token mode: a verify-only service needs only the public keys", async () => {
  const { q, c } = setup();
  const a = await answer(q, c);
  const pub = publicKeysJson(parseSigningKeys(signing));
  assert.ok(!pub.includes(JSON.parse(signing)[0].seed));
  const verifier = createTokenVerifier({ publicKeys: pub, hostnames: [HOST], now: c.now });
  assert.equal((await verifier(a.json.token, { action: "login" })).success, true);
  const other = createTokenVerifier({
    publicKeys: publicKeysJson(parseSigningKeys(JSON.stringify([newSigningKeyEntry("k1")]))),
    hostnames: [HOST],
    now: c.now,
  });
  assert.deepEqual((await other(a.json.token))["error-codes"], ["bad-signature"]);
  const otherHost = createTokenVerifier({ publicKeys: pub, hostnames: ["other.example"], now: c.now });
  assert.deepEqual((await otherHost(a.json.token))["error-codes"], ["hostname-mismatch"]);
});

test("token mode: /answer refuses replays, bad bodies, cross-site and wrong content type", async () => {
  const { q, c } = setup();
  const a = await answer(q, c);
  const replay = await answer(q, c, { challenge: a.challenge, nonce: solveChallenge(a.challenge), signals: human });
  assert.equal(replay.json.error, "duplicate-challenge");
  assert.equal((await answer(q, c, { challenge: "x", nonce: "1" })).json.error, "invalid-challenge");
  assert.equal((await answer(q, c, { challenge: a.challenge, nonce: "12a" })).status, 400);
  assert.equal((await answer(q, c, undefined, { "sec-fetch-site": "cross-site" })).status, 403);
  const big = await q.answerHandler(
    req("/qgate/answer", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: `{"x":"${"a".repeat(9000)}"}`,
    }),
  );
  assert.equal(big.status, 400);
  const wrongCt = await q.answerHandler(
    req("/qgate/answer", { method: "POST", headers: { "content-type": "text/plain" }, body: "{}" }),
  );
  assert.equal(wrongCt.status, 400);
  const arr = await q.answerHandler(
    req("/qgate/answer", { method: "POST", headers: { "content-type": "application/json" }, body: "[1]" }),
  );
  assert.equal(arr.status, 400);
});

test("without tokens configured the answer endpoint is a 404", async () => {
  const q = createQgate({ secret: generateSecret(), hostnames: [HOST] });
  assert.equal((await q.answerHandler(req("/qgate/answer", { method: "POST" }))).status, 404);
});
