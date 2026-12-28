import { test } from "node:test";
import assert from "node:assert/strict";
import { createQgate, memoryStore } from "../src/index.ts";
import { HOST, SECRET, clock, req, responseFor } from "./helpers.ts";

type Google = Record<string, unknown> | "down" | "500";

function setup(google: Google, o: Partial<Parameters<typeof createQgate>[0]> = {}) {
  const c = clock();
  const calls: URLSearchParams[] = [];
  const fakeFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    calls.push(new URLSearchParams(init?.body as URLSearchParams));
    if (google === "down") throw new TypeError("fetch failed");
    if (google === "500") return new Response("oops", { status: 500 });
    return new Response(JSON.stringify(google), { headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const q = createQgate({
    secret: SECRET,
    hostnames: [HOST],
    difficulty: 12,
    now: c.now,
    store: memoryStore({ now: c.now }),
    fetch: fakeFetch,
    ...o,
  });
  return { q, c, calls };
}

async function token(s: ReturnType<typeof setup>, action?: string) {
  const r = await s.q.challengeHandler(req(`/qgate/challenge${action ? `?action=${action}` : ""}`));
  const { challenge } = (await r.json()) as { challenge: string };
  s.c.t += 4000;
  return responseFor(challenge);
}

const both = (s: ReturnType<typeof setup>, qgateResponse: unknown, extra: Record<string, unknown> = {}) =>
  s.q.verifyWithRecaptcha({
    qgateResponse,
    recaptchaResponse: "g-token",
    recaptchaSecret: "rc-secret",
    remoteip: "198.51.100.7",
    ...extra,
  });

test("success only when reCAPTCHA AND qGATE pass; Google gets secret, response and remoteip", async () => {
  const s = setup({ success: true, hostname: HOST });
  const r = await both(s, await token(s));
  assert.equal(r.success, true);
  assert.deepEqual(r["error-codes"], []);
  assert.equal(s.calls[0]?.get("secret"), "rc-secret");
  assert.equal(s.calls[0]?.get("response"), "g-token");
  assert.equal(s.calls[0]?.get("remoteip"), "198.51.100.7");
});

test("reCAPTCHA failing always fails, whatever qGATE says (open mode included)", async () => {
  for (const failMode of ["closed", "open"] as const) {
    const s = setup({ success: false, "error-codes": ["invalid-input-response"] }, { failMode });
    const r = await both(s, await token(s));
    assert.equal(r.success, false);
    assert.deepEqual(r["error-codes"], ["recaptcha-failed"]);
    const m = await both(s, undefined);
    assert.equal(m.success, false);
  }
});

test("qGATE failing fails even when reCAPTCHA passes; low qGATE score fails", async () => {
  const s = setup({ success: true });
  assert.deepEqual((await both(s, "garbage"))["error-codes"], ["invalid-input-response"]);
  assert.deepEqual((await both(s, undefined))["error-codes"], ["missing-input-response"]);
  const r = await s.q.challengeHandler(req("/qgate/challenge"));
  const { challenge } = (await r.json()) as { challenge: string };
  s.c.t += 4000;
  const low = await both(s, responseFor(challenge, { webdriver: true, headless: false, interactions: 3 }));
  assert.equal(low.success, false);
  assert.deepEqual(low["error-codes"], ["low-score"]);
});

test("failMode open: a missing qgate-response passes if reCAPTCHA passes; an invalid one never does", async () => {
  const s = setup({ success: true }, { failMode: "open" });
  const m = await both(s, undefined);
  assert.equal(m.success, true);
  assert.deepEqual(m["error-codes"], ["missing-input-response"]);
  assert.equal((await both(s, "garbage")).success, false);
});

test("Google unreachable, 500 or non-JSON fails closed", async () => {
  for (const g of ["down", "500"] as const) {
    const s = setup(g);
    const r = await both(s, await token(s));
    assert.equal(r.success, false);
    assert.deepEqual(r["error-codes"], ["recaptcha-unreachable"]);
  }
});

test("reCAPTCHA v3: score, action and hostname are checked", async () => {
  const lowScore = setup({ success: true, score: 0.3, action: "login", hostname: HOST });
  assert.equal((await both(lowScore, await token(lowScore, "login"), { action: "login" })).success, false);
  const okV3 = setup({ success: true, score: 0.7, action: "login", hostname: HOST });
  assert.equal((await both(okV3, await token(okV3, "login"), { action: "login" })).success, true);
  const wrongAction = setup({ success: true, score: 0.9, action: "signup", hostname: HOST });
  assert.equal((await both(wrongAction, await token(wrongAction, "login"), { action: "login" })).success, false);
  const wrongHost = setup({ success: true, hostname: "evil.example" });
  assert.equal((await both(wrongHost, await token(wrongHost))).success, false);
  const testKeys = setup({ success: true, hostname: "testkey.google.com" });
  assert.equal((await both(testKeys, await token(testKeys), { checkRecaptchaHostname: false })).success, true);
});

test("a missing reCAPTCHA response is a failure without calling Google; a missing secret is a config error", async () => {
  const s = setup({ success: true });
  const r = await both(s, await token(s), { recaptchaResponse: "" });
  assert.equal(r.success, false);
  assert.equal(s.calls.length, 0);
  await assert.rejects(both(s, "x", { recaptchaSecret: "" }));
});
