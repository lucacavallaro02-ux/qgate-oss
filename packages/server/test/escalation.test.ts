import { test } from "node:test";
import assert from "node:assert/strict";
import { peekChallenge } from "@qgate/protocol";
import { createQgate, memoryStore, type QgateOptions } from "../src/index.ts";
import { clock, HOST, human, req, responseFor, SECRET } from "./helpers.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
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
  const ask = async (ip: string, cookie?: string) => {
    const r = await q.challengeHandler(req("/qgate/challenge", { headers: cookie ? { cookie } : {} }), { ip });
    const body = (await r.json()) as { challenge?: string; difficulty?: number };
    return {
      status: r.status,
      d: body.difficulty,
      challenge: body.challenge ?? "",
      retryAfter: r.headers.get("retry-after"),
      cookie: r.headers.get("set-cookie"),
    };
  };
  const difficulties = async (n: number, ip: (i: number) => string, cookie?: string) => {
    const out: (number | undefined)[] = [];
    for (let i = 0; i < n; i++) out.push((await ask(ip(i), cookie)).d);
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

test("no cookie unless devices is on", async () => {
  assert.equal((await setup().ask("203.0.113.9")).cookie, null);
});

const devices = { escalation: { ...escalation, devices: true } };
const pair = (setCookie: string | null): string => setCookie?.split(";")[0] ?? "";

test("a device seen before today keeps the base work behind a busy shared address", async () => {
  const { c, ask, difficulties } = setup(devices);
  const first = await ask("203.0.113.9");
  assert.match(first.cookie ?? "", /^__Host-qgate=[^;]+; Path=\/; Max-Age=\d+; Secure; HttpOnly; SameSite=Strict$/);
  c.t += DAY;
  await difficulties(16, () => "203.0.113.9");
  assert.equal((await ask("203.0.113.9")).status, 429, "unknown devices are refused");
  const known = await ask("203.0.113.9", pair(first.cookie));
  assert.deepEqual([known.d, known.cookie], [12, null]);
});

test("a cookie collected today, forged or altered gives nothing", async () => {
  const { c, ask, difficulties } = setup(devices);
  const old = pair((await ask("198.51.100.1")).cookie);
  c.t += DAY;
  await difficulties(16, () => "203.0.113.9");
  const fresh = pair((await ask("198.51.100.1")).cookie);
  const forged = `${old.slice(0, -4)}AAAA`;
  for (const cookie of [fresh, forged, "__Host-qgate=x", "__Host-qgate=a.b.c"])
    assert.equal((await ask("203.0.113.9", cookie)).status, 429, cookie);
});

test("each known device has its own growing work, on any address", async () => {
  const { c, ask, difficulties } = setup(devices);
  const cookie = pair((await ask("203.0.113.9")).cookie);
  c.t += DAY;
  assert.deepEqual(await difficulties(8, (i) => `198.51.${i}.1`, cookie), [12, 12, 12, 12, 13, 13, 14, 14]);
});

test("a stock of known devices behind one address still adds up, with eight times the allowance", async () => {
  const { c, ask } = setup(devices);
  const stock: string[] = [];
  for (let i = 0; i < 40; i++) stock.push(pair((await ask(`10.${i}.0.1`)).cookie));
  c.t += DAY;
  const d: (number | undefined)[] = [];
  for (const cookie of stock) d.push((await ask("203.0.113.9", cookie)).d);
  assert.deepEqual([d[31], d[32]], [12, 13]);
});

test("escalated challenges live long enough to be solved", async () => {
  const { ask, difficulties } = setup();
  const life = (challenge: string) => {
    const p = peekChallenge(challenge);
    return p && p.exp - p.iat;
  };
  assert.equal(life((await ask("203.0.113.9")).challenge), 120);
  await difficulties(4, () => "203.0.113.9");
  assert.equal(life((await ask("203.0.113.9")).challenge), 600);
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
