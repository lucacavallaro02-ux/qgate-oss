// Simulates farms and real people against the experimental escalation (docs/ESCALATION.md), through the
// real challenge handler with a fake clock. Nothing is solved: the work is read from each answer.
// Run: node packages/server/bench/escalation.ts
import { createQgate, memoryStore, type QgateOptions } from "../src/index.ts";
import { generateSecret } from "../src/keys.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Measured 2026-12-28 in Chromium on a desktop-class core, d = 18: 115 ms on average. */
const BROWSER_HASHES_PER_SECOND = 2 ** 18 / 0.115;
const print = (line: string) => process.stdout.write(`${line}\n`);

type Escalation = QgateOptions["escalation"];

function site(escalation: Escalation) {
  const clock = { t: 500_000 * HOUR };
  const now = () => clock.t;
  const store = memoryStore({ now, maxCounters: 1_000_000 });
  const q = createQgate({ secret: generateSecret(), hostnames: ["example.com"], store, now, escalation });
  /** Asks for one challenge: its difficulty, or null when refused, and the device cookie if one was set. */
  const ask = async (ip: string, cookie?: string) => {
    const headers = new Headers({ host: "example.com" });
    if (cookie) headers.set("cookie", cookie);
    const r = await q.challengeHandler(new Request("https://example.com/qgate/challenge", { headers }), { ip });
    const body = (await r.json()) as { difficulty?: number };
    return { d: body.difficulty ?? null, cookie: r.headers.get("set-cookie")?.split(";")[0] };
  };
  return { clock, ask };
}

const OFF: Escalation = undefined;
const ON: Escalation = {};
const DEVICES: Escalation = { devices: true };
const otherAddress = (i: number) => `10.${Math.floor(i / 256)}.${i % 256}.1`;

async function farm(name: string, escalation: Escalation, perHour: number, ip: (i: number) => string, stock = 0) {
  const s = site(escalation);
  const cookies: string[] = [];
  for (let i = 0; i < stock; i++) {
    const c = (await s.ask(otherAddress(i))).cookie;
    if (c) cookies.push(c);
  }
  s.clock.t += DAY;
  let granted = 0;
  let hashes = 0;
  for (let i = 0; i < perHour; i++) {
    const { d } = await s.ask(ip(i), cookies[i % Math.max(1, cookies.length)]);
    if (d !== null) {
      granted++;
      hashes += 2 ** d;
    }
    s.clock.t += HOUR / perHour;
  }
  const cpu = hashes / BROWSER_HASHES_PER_SECOND / Math.max(1, granted);
  print(`${name.padEnd(52)} ${String(granted).padStart(6)} of ${perHour}/h   ${cpu.toFixed(2)} s of browser each`);
}

const one = () => "203.0.113.9";
const subnet = (i: number) => `203.0.113.${i % 256}`;
const rotating = (i: number) => `${11 + Math.floor(i / 65536)}.${Math.floor(i / 256) % 256}.${i % 256}.7`;
print("Farms: challenges granted in one hour");
await farm("today, one address", OFF, 80_000, one);
await farm("escalation, one address", ON, 80_000, one);
await farm("escalation, 256 addresses of one /24", ON, 80_000, subnet);
await farm("escalation + devices, one address, no cookies", DEVICES, 80_000, one);
await farm("escalation + devices, one address, 5000 old cookies", DEVICES, 80_000, one, 5000);
await farm("escalation, a new residential address every time", ON, 80_000, rotating);

/** `share` of the people have a cookie from an earlier day. Each sends one form in the same hour. */
async function people(name: string, escalation: Escalation, count: number, share: number, farmToo = false) {
  const s = site(escalation);
  const cookies: (string | undefined)[] = [];
  for (let i = 0; i < count; i++) cookies.push(i < count * share ? (await s.ask(otherAddress(i))).cookie : undefined);
  s.clock.t += DAY;
  if (farmToo) for (let i = 0; i < 200; i++) await s.ask(one());
  let fast = 0;
  let slow = 0;
  let refused = 0;
  for (let i = 0; i < count; i++) {
    // Known and new devices interleaved, deterministically.
    const { d } = await s.ask(one(), cookies[(i * 7919) % count]);
    if (d === null) refused++;
    else if (2 ** d / BROWSER_HASHES_PER_SECOND <= 1) fast++;
    else slow++;
    s.clock.t += HOUR / count / 2;
  }
  const pc = (n: number) => `${Math.round((100 * n) / count)}%`.padStart(4);
  print(`${name.padEnd(52)} up to 1 s ${pc(fast)}   1 to 30 s ${pc(slow)}   refused ${pc(refused)}`);
}

print("\nPeople behind one shared address, one form each in the same hour (average wait on a desktop)");
for (const n of [30, 100, 300, 1000]) {
  await people(`${n} people, no device recognition`, ON, n, 0);
  await people(`${n} people, devices, 60% seen before`, DEVICES, n, 0.6);
}
await people("30 people + a farm on the address, no devices", ON, 30, 0, true);
await people("30 people + a farm on the address, 60% seen before", DEVICES, 30, 0.6, true);

print("\nCost of 1,000 exercises like the one at each position in the hour (one address, defaults)");
/** USD for 1,000 exercises: an RTX 4090 at $0.33/h, and the browser on a $0.0035/h cloud core. */
const usd = (hashes: number, perSecond: number, perHour: number) => ((1000 * hashes) / perSecond / 3600) * perHour;
for (const n of [30, 50, 80, 110, 150, 220, 240]) {
  const d = 18 + Math.max(0, Math.ceil((n - 30) / 10));
  const browser = 2 ** d / BROWSER_HASHES_PER_SECOND;
  print(
    [
      `request ${n}`.padEnd(12),
      `${d} bits`,
      `browser ${browser.toFixed(1)} s`.padEnd(20),
      `GPU $${usd(2 ** d, 22e9, 0.33).toPrecision(2)}`.padEnd(14),
      `browser farm $${usd(2 ** d, BROWSER_HASHES_PER_SECOND, 0.0035).toPrecision(2)}`.padEnd(24),
      d > 26 ? "refused (over the 26-bit limit)" : "",
    ].join("  "),
  );
}
