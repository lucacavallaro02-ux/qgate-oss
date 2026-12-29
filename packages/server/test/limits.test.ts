import { test } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { createQgate, memoryStore, type QgateOptions } from "../src/index.ts";
import { startSidecar } from "../src/sidecar.ts";
import { clock, HOST, req, responseFor, SECRET } from "./helpers.ts";

const DAY = 86_400_000;

function setup(extra: Partial<QgateOptions> = {}) {
  const c = clock();
  const q = createQgate({
    secret: SECRET,
    hostnames: [HOST],
    difficulty: 12,
    now: c.now,
    store: memoryStore({ now: c.now }),
    limits: { email: { max: 2, windowSeconds: 86_400 } },
    ...extra,
  });
  const response = async () => {
    const r = (await (await q.challengeHandler(req())).json()) as { challenge: string };
    c.t += 5000;
    return responseFor(r.challenge);
  };
  const send = async (email: string) => {
    const v = await q.verify(await response(), { limitBy: { email } });
    return v.success ? "ok" : v["error-codes"][0];
  };
  return { c, q, response, send };
}

test("the same value passes max times per window, from any address", async () => {
  const { c, send } = setup();
  assert.deepEqual(
    [await send("a@x.com"), await send("a@x.com"), await send("a@x.com")],
    ["ok", "ok", "limit-exceeded"],
  );
  assert.equal(await send("b@x.com"), "ok");
  c.t += DAY;
  assert.equal(await send("a@x.com"), "ok");
});

test("spellings that reach the same mailbox count as one", async () => {
  const { send } = setup();
  assert.equal(await send("Mario.Rossi+1@gmail.com"), "ok");
  assert.equal(await send(" mariorossi@googlemail.com "), "ok");
  assert.equal(await send("m.ariorossi+zz@GMAIL.com"), "limit-exceeded");
  // Dots matter outside Gmail.
  assert.equal(await send("mario.rossi@x.com"), "ok");
  assert.equal(await send("mariorossi@x.com"), "ok");
  assert.equal(await send("mariorossi@x.com"), "ok");
});

test("a response that fails does not use up somebody else's allowance", async () => {
  const { q, send } = setup();
  for (let i = 0; i < 5; i++) await q.verify("garbage", { limitBy: { email: "a@x.com" } });
  assert.equal(await send("a@x.com"), "ok");
});

test('failMode "open": leaving the field out does not skip the limit', async () => {
  const { q } = setup({ failMode: "open" });
  const send = async () => (await q.verify("", { limitBy: { email: "a@x.com" } })).success;
  assert.deepEqual([await send(), await send(), await send()], [true, true, false]);
});

test("verifyWithRecaptcha counts only submissions that pass both checks", async () => {
  let google = false;
  const { q, response } = setup({
    fetch: (async () => new Response(JSON.stringify({ success: google, hostname: HOST }))) as unknown as typeof fetch,
  });
  const send = async () => {
    const r = await q.verifyWithRecaptcha({
      qgateResponse: await response(),
      recaptchaResponse: "t",
      recaptchaSecret: "s",
      limitBy: { email: "a@x.com" },
    });
    return r["error-codes"].join();
  };
  assert.deepEqual([await send(), await send(), await send()], Array(3).fill("recaptcha-failed"));
  google = true;
  assert.deepEqual([await send(), await send(), await send()], ["", "", "limit-exceeded"]);
});

test("an unknown limit name or invalid settings are configuration errors", async () => {
  const { q, response } = setup();
  const r = await response();
  await assert.rejects(q.verify(r, { limitBy: { phone: "1" } }), /phone/);
  for (const bad of [
    { max: 0, windowSeconds: 60 },
    { max: 1, windowSeconds: 59 },
    { max: 1.5, windowSeconds: 60 },
  ])
    assert.throws(() => setup({ limits: { email: bad } }), /limits/);
});

test("sidecar: escalation and limits from the environment, limit_<name> and remoteip in /verify", async () => {
  const server = await startSidecar({
    port: 0,
    host: "127.0.0.1",
    env: {
      QGATE_SECRET: SECRET,
      QGATE_HOSTNAMES: HOST,
      QGATE_DIFFICULTY: "12",
      QGATE_ESCALATION: '{"free":3,"step":1}',
      QGATE_LIMITS: '{"email":{"max":1,"windowSeconds":3600}}',
    },
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const ask = async () => {
    const r = await fetch(`${base}/qgate/challenge`, {
      headers: { "x-forwarded-host": HOST, "x-forwarded-for": "203.0.113.9" },
    });
    return (await r.json()) as { challenge: string; difficulty: number };
  };
  const verify = async (challenge: string, signals?: unknown) => {
    const body = new URLSearchParams({
      response: responseFor(challenge, signals),
      limit_email: "a@x.com",
      remoteip: "203.0.113.9",
    });
    return (await (await fetch(`${base}/verify`, { method: "POST", body })).json()) as { "error-codes": string[] };
  };
  try {
    const first = await ask();
    assert.equal(first.difficulty, 12);
    assert.deepEqual((await verify(first.challenge))["error-codes"], []);
    assert.deepEqual((await verify((await ask()).challenge, null))["error-codes"], ["limit-exceeded"]);
    // 2 requests, 2 for the strike (invalid signals), and this one: 5th, 2 over the allowance.
    assert.equal((await ask()).difficulty, 14);
  } finally {
    server.close();
  }
});

test("sidecar: unreadable settings stop it at startup", async () => {
  for (const env of [{ QGATE_ESCALATION: "{free:3}" }, { QGATE_LIMITS: "[]" }])
    await assert.rejects(
      startSidecar({ port: 0, host: "127.0.0.1", env: { QGATE_SECRET: SECRET, QGATE_HOSTNAMES: HOST, ...env } }),
      /QGATE_/,
    );
});
