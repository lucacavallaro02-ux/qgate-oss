// Simulates farms and real people against the escalation option (docs/ESCALATION.md), through the
// real challenge handler with a fake clock. Nothing is solved: the work is read from each answer.
// Run: node packages/server/bench/escalation.ts
import { createQgate, memoryStore, type QgateOptions } from "../src/index.ts";
import { generateSecret } from "../src/keys.ts";

const HOUR = 3_600_000;
/** Measured 2026-12-28 in Chromium on a desktop-class core, d = 18: 115 ms on average. */
const BROWSER_HASHES_PER_SECOND = 2 ** 18 / 0.115;
const print = (line: string) => process.stdout.write(`${line}\n`);

type Escalation = QgateOptions["escalation"];

function site(escalation: Escalation) {
  const clock = { t: 500_000 * HOUR };
  const now = () => clock.t;
  const store = memoryStore({ now, maxCounters: 1_000_000 });
  const q = createQgate({ secret: generateSecret(), hostnames: ["example.com"], store, now, escalation });
  /** Asks for one challenge: its difficulty, or null when refused. */
  const ask = async (ip: string) => {
    const headers = { host: "example.com" };
    const r = await q.challengeHandler(new Request("https://example.com/qgate/challenge", { headers }), { ip });
    return ((await r.json()) as { difficulty?: number }).difficulty ?? null;
  };
  return { clock, ask };
}

const OFF: Escalation = undefined;
const ON: Escalation = {};

async function farm(name: string, escalation: Escalation, perHour: number, ip: (i: number) => string) {
  const s = site(escalation);
  let granted = 0;
  let hashes = 0;
  for (let i = 0; i < perHour; i++) {
    const d = await s.ask(ip(i));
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
await farm("escalation, a new residential address every time", ON, 80_000, rotating);

/** Each person sends one form in the same hour: one request each (see the widget tests). */
async function people(name: string, escalation: Escalation, count: number, farmToo = false) {
  const s = site(escalation);
  if (farmToo) for (let i = 0; i < 200; i++) await s.ask(one());
  let fast = 0;
  let slow = 0;
  let refused = 0;
  for (let i = 0; i < count; i++) {
    const d = await s.ask(one());
    if (d === null) refused++;
    else if (2 ** d / BROWSER_HASHES_PER_SECOND <= 1) fast++;
    else slow++;
    s.clock.t += HOUR / count / 2;
  }
  const pc = (n: number) => `${Math.round((100 * n) / count)}%`.padStart(4);
  print(`${name.padEnd(52)} up to 1 s ${pc(fast)}   1 to 30 s ${pc(slow)}   refused ${pc(refused)}`);
}

print("\nPeople behind one shared address, one form each in the same hour (average wait on a desktop)");
for (const n of [30, 50, 100, 300]) await people(`${n} people`, ON, n);
await people("30 people + a farm on the address", ON, 30, true);
await people("300 people, free: 150, step: 50", { free: 150, step: 50 }, 300);
await farm("farm, one address, free: 150, step: 50", { free: 150, step: 50 }, 80_000, one);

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
