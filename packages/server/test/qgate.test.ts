import { test } from "node:test";
import assert from "node:assert/strict";
import { b64url } from "@qgate/protocol";
import { computeScore, createQgate, memoryStore, QgateConfigError, type Store } from "../src/index.ts";
import { HOST, SECRET, clock, human, req, responseFor } from "./helpers.ts";

const make = (o: Partial<Parameters<typeof createQgate>[0]> = {}) => {
  const c = clock();
  const q = createQgate({
    secret: SECRET,
    hostnames: [HOST],
    difficulty: 12,
    now: c.now,
    store: memoryStore({ now: c.now }),
    ...o,
  });
  return { q, c };
};

async function challenge(
  q: ReturnType<typeof createQgate>,
  path = "/qgate/challenge",
  headers: Record<string, string> = {},
) {
  const r = await q.challengeHandler(req(path, { headers }), { ip: "203.0.113.9" });
  return {
    status: r.status,
    body: (await r.json()) as { challenge: string; difficulty: number; expiresAt: number; error?: string },
    headers: r.headers,
  };
}

test("startup refuses missing, short, low-entropy and published secrets, and bad options", () => {
  const bad = [
    undefined,
    "",
    "abc",
    b64url(new Uint8Array(32).fill(7)),
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    "your-secret-here",
  ];
  for (const secret of bad)
    assert.throws(() => createQgate({ secret, hostnames: [HOST] }), QgateConfigError, String(secret));
  assert.throws(() => createQgate({ secret: SECRET, hostnames: [] }), QgateConfigError);
  assert.throws(() => createQgate({ secret: SECRET, hostnames: ["bad host"] }));
  assert.throws(() => createQgate({ secret: SECRET, hostnames: [HOST], difficulty: 30 }), QgateConfigError);
  assert.throws(
    () => createQgate({ secret: SECRET, hostnames: [HOST], failMode: "maybe" as "open" }),
    QgateConfigError,
  );
});

test("challenge endpoint: JSON, no-store, hostname from Origin/Host, cross-site refused", async () => {
  const { q } = make();
  const ok = await challenge(q);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("cache-control"), "no-store");
  assert.match(ok.headers.get("content-type") ?? "", /^application\/json/);
  assert.equal(ok.body.difficulty, 12);
  assert.equal((await challenge(q, "/qgate/challenge", { origin: "https://example.com" })).status, 200);
  assert.equal(
    (await challenge(q, "/qgate/challenge", { origin: "https://evil.example" })).body.error,
    "hostname-mismatch",
  );
  assert.equal((await challenge(q, "/qgate/challenge", { "sec-fetch-site": "cross-site" })).status, 403);
  assert.equal((await challenge(q, "/qgate/challenge", { host: "evil.example" })).status, 403);
  assert.equal((await challenge(q, "/qgate/challenge?action=bad%20action")).status, 400);
  const post = await q.challengeHandler(req("/qgate/challenge", { method: "POST", body: "{}" }));
  assert.equal(post.status, 405);
});

test("wildcard hostnames match subdomains only", async () => {
  const { q } = make({ hostnames: ["*.example.com"] });
  assert.equal((await challenge(q, "/qgate/challenge", { host: "www.example.com" })).status, 200);
  assert.equal((await challenge(q, "/qgate/challenge", { host: "example.com" })).status, 403);
  assert.equal((await challenge(q, "/qgate/challenge", { host: "badexample.com" })).status, 403);
});

test("a solved challenge verifies once (reCAPTCHA-shaped result), then is a duplicate", async () => {
  const { q, c } = make();
  const { body } = await challenge(q, "/qgate/challenge?action=login");
  const resp = responseFor(body.challenge);
  c.t += 5000;
  const r = await q.verify(resp, { action: "login" });
  assert.deepEqual(r, {
    success: true,
    score: 0.9,
    action: "login",
    hostname: HOST,
    challenge_ts: new Date(c.t - 5000).toISOString(),
    "error-codes": [],
  });
  const again = await q.verify(resp, { action: "login" });
  assert.equal(again.success, false);
  assert.deepEqual(again["error-codes"], ["timeout-or-duplicate"]);
});

test("verify rejects missing, garbage, tampered, wrong action, expired and insufficient work", async () => {
  const { q, c } = make();
  assert.deepEqual((await q.verify(undefined))["error-codes"], ["missing-input-response"]);
  assert.deepEqual((await q.verify(""))["error-codes"], ["missing-input-response"]);
  assert.deepEqual((await q.verify(42))["error-codes"], ["invalid-input-response"]);
  assert.deepEqual((await q.verify("x".repeat(5000)))["error-codes"], ["invalid-input-response"]);
  assert.deepEqual((await q.verify("not base64!"))["error-codes"], ["invalid-input-response"]);
  const proto = b64url(new TextEncoder().encode('{"c":"a","n":"1","__proto__":{"x":1}}'));
  assert.deepEqual((await q.verify(proto))["error-codes"], ["invalid-input-response"]);

  const { body } = await challenge(q, "/qgate/challenge?action=login");
  const tampered = body.challenge.replace(
    /\.([^.]+)$/,
    (_m, tag: string) => `.${tag.startsWith("A") ? "B" : "A"}${tag.slice(1)}`,
  );
  assert.deepEqual((await q.verify(responseFor(tampered, human, "0")))["error-codes"], ["bad-signature"]);
  assert.deepEqual((await q.verify(responseFor(body.challenge), { action: "signup" }))["error-codes"], [
    "action-mismatch",
  ]);
  // A failed check does not consume the challenge: the right action still verifies.
  c.t += 2000;
  assert.equal((await q.verify(responseFor(body.challenge), { action: "login" })).success, true);

  const lazy = await challenge(q);
  let n = 0;
  // Find a nonce that does NOT meet the difficulty.
  for (; ; n++) {
    const r = await q.verify(responseFor(lazy.body.challenge, human, String(n)));
    if (r["error-codes"][0] === "insufficient-work") break;
    if (r.success) assert.fail("unexpected success");
  }
  const old = await challenge(q);
  c.t += 121_000;
  assert.deepEqual((await q.verify(responseFor(old.body.challenge)))["error-codes"], ["timeout-or-duplicate"]);
});

test("a challenge for another deployment (other secret) is refused; rotation accepts the old secret", async () => {
  const a = make();
  const other = make({ secret: (await import("../src/keys.ts")).generateSecret() });
  const { body } = await challenge(other.q);
  assert.deepEqual((await a.q.verify(responseFor(body.challenge)))["error-codes"], ["bad-signature"]);
  const rotated = make({ secrets: [(await import("../src/keys.ts")).generateSecret(), SECRET] });
  const fromOld = await challenge(a.q);
  rotated.c.t = a.c.t + 3000;
  assert.equal((await rotated.q.verify(responseFor(fromOld.body.challenge))).success, true);
});

test("failMode: closed by default; open lets only a MISSING response through, never an invalid one", async () => {
  const closed = make().q;
  assert.equal((await closed.verify(undefined)).success, false);
  const open = make({ failMode: "open" }).q;
  const missing = await open.verify(undefined);
  assert.equal(missing.success, true);
  assert.equal(missing.score, 0.1);
  assert.deepEqual(missing["error-codes"], ["missing-input-response"]);
  assert.equal((await open.verify("garbage")).success, false);
  assert.equal((await open.verify(responseFor("qgc1.e30.AAAA", human, "0"))).success, false);
});

test("score: forged or missing signals, webdriver, too fast and native solver rates lower it", async () => {
  const { q, c } = make();
  const run = async (signals: unknown, waitMs: number) => {
    const { body } = await challenge(q);
    c.t += waitMs;
    return (await q.verify(responseFor(body.challenge, signals))).score;
  };
  assert.equal(await run(human, 5000), 0.9);
  assert.equal(await run(null, 5000), 0.1);
  assert.equal(await run({ ...human, extra: 1 }, 5000), 0.1);
  assert.equal(await run({ ...human, webdriver: true }, 5000), 0.1);
  assert.equal(await run({ ...human, interactions: 0 }, 5000), 0.8);
  assert.equal(await run(human, 200), 0.6); // too fast for a person
});

test("score: implied hash rate (nonce+1)/elapsed flags native solvers, never client timings", () => {
  const base = { signals: human, maxHashRate: 3_000_000, minHumanMs: 1000 };
  // 2^16 hashes in 300 ms = 218 kH/s: a browser.
  assert.deepEqual(computeScore({ ...base, nonce: 65_535, elapsedMs: 300 }).reasons, ["too-fast"]);
  assert.equal(computeScore({ ...base, nonce: 65_535, elapsedMs: 4000 }).score, 0.9);
  // 2^22 hashes in 1.2 s = 3.5 MH/s: faster than any browser solver.
  const native = computeScore({ ...base, nonce: 4_194_303, elapsedMs: 1200 });
  assert.deepEqual(native.reasons, ["native-solver"]);
  assert.equal(native.score, 0.4);
  assert.ok(native.impliedHashRate > 3_000_000);
  // Client-reported fields beyond the three strict signals are refused (fail closed).
  assert.equal(computeScore({ ...base, signals: { ...human, solveMs: 9999 }, nonce: 1, elapsedMs: 5000 }).score, 0.1);
});

test("adaptive difficulty and hard rate limit per IP", async () => {
  const { q } = make();
  const ds: number[] = [];
  for (let i = 0; i < 125; i++) ds.push((await challenge(q)).body.difficulty);
  assert.equal(ds[0], 12);
  assert.equal(ds[31], 14);
  assert.equal(ds[124], 16);
  const limited = make({ store: { claim: async () => true, hit: async () => 5000 } satisfies Store });
  const r = await challenge(limited.q);
  assert.equal(r.status, 429);
  assert.equal(r.body.error, "rate-limited");
});

test("store keys are hashes, never raw client input", async () => {
  const keys: string[] = [];
  const spy: Store = {
    claim: async (k) => (keys.push(k), true),
    hit: async (k) => (keys.push(k), 1),
  };
  const { q, c } = make({ store: spy });
  const { body } = await challenge(q);
  c.t += 3000;
  await q.verify(responseFor(body.challenge));
  assert.ok(keys.length >= 2);
  for (const k of keys) {
    assert.match(k.split(":").at(-1) ?? "", /^[0-9a-f]{40}$/);
    assert.ok(!k.includes("203.0.113.9"));
  }
});

test("no client IP: no shared bucket, so one client cannot lock everyone out (S2)", async () => {
  const { q } = make();
  const warn = console.warn;
  console.warn = () => {};
  try {
    for (let i = 0; i < 1300; i++) {
      const r = await q.challengeHandler(req());
      assert.equal(r.status, 200);
    }
    const r = (await (await q.challengeHandler(req())).json()) as { difficulty: number };
    assert.equal(r.difficulty, 12);
  } finally {
    console.warn = warn;
  }
});

test("IPv6 clients share one bucket per /64 (S1); trustProxy counts hops from the right (S4)", async () => {
  const { ipBucket, clientIp } = await import("../src/http.ts");
  assert.equal(ipBucket("2001:db8:1:2:aaaa::1"), "2001:db8:1:2::/64");
  assert.equal(ipBucket("2001:0db8:0001:0002:ffff:ffff:ffff:ffff"), "2001:db8:1:2::/64");
  assert.equal(ipBucket("::ffff:203.0.113.9"), "203.0.113.9");
  assert.equal(ipBucket("203.0.113.9"), "203.0.113.9");
  const h = new Headers({ "x-forwarded-for": "6.6.6.6, 198.51.100.1, 10.0.0.2" });
  assert.equal(clientIp(h, 1, "10.0.0.9"), "10.0.0.2");
  assert.equal(clientIp(h, 2, "10.0.0.9"), "198.51.100.1");
  assert.equal(clientIp(new Headers(), 1, "10.0.0.9"), "10.0.0.9");
  assert.equal(clientIp(h, 0, undefined), null);
  const { q } = make();
  const ds: number[] = [];
  for (let i = 0; i < 40; i++) {
    const r = await q.challengeHandler(req(), { ip: `2001:db8:1:2::${i.toString(16)}` });
    ds.push(((await r.json()) as { difficulty: number }).difficulty);
  }
  assert.equal(ds.at(-1), 14, "40 addresses in one /64 count as one client");
});

test("the hostname allow-list is applied after the MAC, never from unauthenticated JSON (S3)", async () => {
  const other = make({ hostnames: ["other.example"] });
  const { q } = make();
  const r = await other.q.challengeHandler(req("/qgate/challenge", { headers: { host: "other.example" } }));
  const { challenge: ch } = (await r.json()) as { challenge: string };
  // Same secret, hostname outside q's allow-list: MAC ok, then refused by the allow-list.
  assert.deepEqual((await q.verify(responseFor(ch)))["error-codes"], ["hostname-mismatch"]);
});
