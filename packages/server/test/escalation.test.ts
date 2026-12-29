import { test } from "node:test";
import assert from "node:assert/strict";
import { peekChallenge } from "@qgate/protocol";
import { createQgate, memoryStore, type QgateOptions } from "../src/index.ts";
import { clock, HOST, human, req, responseFor, SECRET } from "./helpers.ts";

const HOUR = 3_600_000;
// 4 free requests an hour, then one more bit every 2; refused above 18 bits.
const escalation = { free: 4, step: 2, maxDifficulty: 18 };

function setup(extra: Partial<QgateOptions> = {}) {
  const c = clock(Math.ceil(1_800_000_000_000 / HOUR) * HOUR);
  const q = createQgate({
    secret: SECRET,
    hostnames: [HOST],
    difficulty: 12,
    now: c.now,
    store: memoryStore({ now: c.now }),
    escalation,
    ...extra,
  });
  const ask = async (ip: string) => {
    const r = await q.challengeHandler(req(), { ip });
    const body = (await r.json()) as { challenge?: string; difficulty?: number };
    return {
      status: r.status,
      d: body.difficulty,
      challenge: body.challenge ?? "",
      retryAfter: r.headers.get("retry-after"),
      cookie: r.headers.get("set-cookie"),
    };
  };
  const difficulties = async (n: number, ip: (i: number) => string) => {
    const out: (number | undefined)[] = [];
    for (let i = 0; i < n; i++) out.push((await ask(ip(i))).d);
    return out;
  };
  return { c, q, ask, difficulties };
}

test("work doubles again and again for one address, then it is refused until the window ends", async () => {
  const { c, ask, difficulties } = setup();
  assert.deepEqual(await difficulties(10, () => "203.0.113.9"), [12, 12, 12, 12, 13, 13, 14, 14, 15, 15]);
  assert.deepEqual(await difficulties(6, () => "203.0.113.9"), [16, 16, 17, 17, 18, 18]);
  c.t += HOUR / 2;
  const refused = await ask("203.0.113.9");
  assert.deepEqual([refused.status, refused.retryAfter], [429, "1800"]);
  assert.equal((await ask("198.51.100.1")).d, 12, "other addresses are not affected");
  c.t += HOUR / 2;
  assert.equal((await ask("203.0.113.9")).d, 12, "a new window starts from the base");
});

test("waiting a minute does not reset the work", async () => {
  const { c, difficulties } = setup();
  await difficulties(8, () => "203.0.113.9");
  c.t += 60_000;
  assert.deepEqual(await difficulties(1, () => "203.0.113.9"), [15]);
});

test("addresses of the same /24 (or IPv6 /48) add up, with four times the allowance", async () => {
  const { difficulties } = setup();
  const v4 = await difficulties(25, (i) => `203.0.113.${i}`);
  assert.deepEqual([v4[15], v4[16], v4[24]], [12, 13, 14]);
  const v6 = await difficulties(17, (i) => `2001:db8:1:${i.toString(16)}::1`);
  assert.deepEqual([v6[15], v6[16]], [12, 13]);
});

test("a response scored as automated makes the next exercise heavier for that address", async () => {
  const { q, ask } = setup();
  const { challenge } = await ask("203.0.113.9");
  const bot = responseFor(challenge, { ...human, webdriver: true });
  assert.equal((await q.verify(bot, { ip: "203.0.113.9" })).score, 0.1);
  // 1 + 4 (strike: two steps) + 1 = 6th hit, 2 over the allowance.
  assert.equal((await ask("203.0.113.9")).d, 13);
});

test("a reCAPTCHA Google rejects counts as a strike; an expired, missing or misconfigured one does not", async () => {
  const google = (body: object | null) =>
    (async () => {
      if (!body) throw new Error("down");
      return new Response(JSON.stringify(body));
    }) as unknown as typeof fetch;
  const next = async (body: object | null, recaptchaResponse: string) => {
    const { c, q, ask } = setup({ fetch: google(body) });
    const { challenge } = await ask("203.0.113.9");
    c.t += 5000;
    await q.verifyWithRecaptcha({
      qgateResponse: responseFor(challenge),
      recaptchaResponse,
      recaptchaSecret: "s",
      remoteip: "203.0.113.9",
    });
    return (await ask("203.0.113.9")).d;
  };
  assert.equal(await next({ success: false, "error-codes": ["invalid-input-response"] }, "token"), 13);
  assert.equal(await next({ success: true, hostname: HOST, score: 0.1 }, "token"), 13);
  assert.equal(await next({ success: false, "error-codes": ["invalid-input-secret"] }, "token"), 12);
  assert.equal(await next({ success: false, "error-codes": ["timeout-or-duplicate"] }, "token"), 12);
  assert.equal(await next({ success: false }, ""), 12);
  assert.equal(await next(null, "token"), 12);
  assert.equal(await next({ success: true, hostname: HOST }, "token"), 12);
});

test("no cookie is ever set", async () => {
  assert.equal((await setup().ask("203.0.113.9")).cookie, null);
});

test("challenges live 10 minutes, to be solved in time and renewed rarely", async () => {
  const p = peekChallenge((await setup().ask("203.0.113.9")).challenge);
  assert.equal(p && p.exp - p.iat, 600);
});

test("invalid escalation settings are refused at startup", () => {
  for (const bad of [
    { free: 0 },
    { step: 0 },
    { step: 1.5 },
    { maxDifficulty: 11 },
    { maxDifficulty: 29 },
    { windowSeconds: 59 },
  ])
    assert.throws(() => setup({ escalation: { ...escalation, ...bad } }), /escalation/);
});

test("off by default: the limits stay per minute", async () => {
  const { c, difficulties } = setup({ escalation: undefined });
  assert.equal((await difficulties(31, () => "203.0.113.9")).at(-1), 14);
  c.t += 60_000;
  assert.deepEqual(await difficulties(1, () => "203.0.113.9"), [12]);
});
