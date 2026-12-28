// Measures the experimental memory-hard work (docs/MEMORY_HARD.md) end to end: the shipped qgate.js in
// Chromium solves real challenges from createQgate, which then verifies them.
// Run: node packages/server/bench/memory.mjs [samples]     Needs Playwright; CHROMIUM_PATH picks the browser.
import http from "node:http";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { scrypt } from "node:crypto";
import { promisify } from "node:util";
import { createQgate } from "../src/index.ts";
import { verifyMemoryWork } from "../src/memory.ts";
import { generateSecret } from "../src/keys.ts";

const { chromium } = createRequire(import.meta.url)("playwright");
const samples = Number(process.argv[2] ?? 40);
// eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed file names in this repo
const file = (name) => readFileSync(new URL(`../browser/${name}`, import.meta.url));
const scripts = { "/qgate.js": file("qgate.js"), "/qgate-worker.js": file("qgate-worker.js") };
const quantile = (a, q) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(q * a.length))];
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const ms = (x) => (x < 1 ? x.toFixed(3) : x.toFixed(x < 100 ? 1 : 0));

const print = (line) => process.stdout.write(`${line}\n`);

const secret = generateSecret();
let current;
const server = http.createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  if (path === "/qgate/challenge") {
    const r = await current.challengeHandler(new Request(`http://localhost${req.url}`, { headers: req.headers }));
    res.writeHead(r.status, { "content-type": "application/json" }).end(await r.text());
  } else if (scripts[path]) {
    res.writeHead(200, { "content-type": "text/javascript" }).end(scripts[path]);
  } else {
    // Same policy as the site: no 'wasm-unsafe-eval', no inline script.
    res
      .writeHead(200, {
        "content-type": "text/html",
        "content-security-policy": "default-src 'none'; script-src 'self'; worker-src 'self'; connect-src 'self'",
      })
      .end('<!doctype html><script src="/qgate.js"></script><form data-qgate></form>');
  }
});
await new Promise((r) => server.listen(0, r));
const origin = `http://localhost:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });

async function measure({ options, count, throttle = 1, inline = false }) {
  current = createQgate({ secret, hostnames: ["localhost"], challengeTtl: 600, ...options });
  const page = await browser.newPage();
  if (inline) await page.addInitScript(() => delete window.Worker);
  await page.goto(origin);
  if (throttle > 1)
    await (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: throttle });
  const solve = [];
  const verify = [];
  let evaluations = 0;
  for (let i = 0; i < count; i++) {
    const r = await page.evaluate(async () => {
      const t = performance.now();
      window.qgate.reset(document.forms[0]);
      const value = await window.qgate.execute(document.forms[0]);
      return { value, ms: performance.now() - t };
    });
    const t = performance.now();
    const v = await current.verify(r.value);
    verify.push(performance.now() - t);
    if (!v.success) throw new Error(`refused: ${v["error-codes"]}`);
    solve.push(r.ms);
    evaluations += Number(JSON.parse(Buffer.from(r.value, "base64url")).w ?? 0) + 1;
  }
  await page.close();
  return { solve, verify, perEvaluation: solve.reduce((a, b) => a + b, 0) / evaluations };
}

print(`cores ${availableParallelism()}, node ${process.version}, Chromium ${browser.version()}, ${samples} samples`);
print("\nBrowser solve (worker) and server verify, ms");
const row = (name, r) =>
  print(
    `${name.padEnd(26)} mean ${ms(mean(r.solve))}  p50 ${ms(quantile(r.solve, 0.5))}  p95 ${ms(quantile(r.solve, 0.95))}  | verify p50 ${ms(quantile(r.verify, 0.5))}  p95 ${ms(quantile(r.verify, 0.95))}`,
  );
row("today: sha256 d=18", await measure({ options: { difficulty: 18 }, count: samples }));
for (const [logN, bits] of [
  [13, 3],
  [14, 3],
  [14, 4],
  [15, 3],
])
  row(
    `scrypt ${2 ** (logN - 10)} MiB, ${bits} bits`,
    await measure({ options: { difficulty: 14, memory: { logN, bits } }, count: samples }),
  );

print("\nOne evaluation in the browser main thread, CPU slowed down by DevTools (not a real phone), ms");
for (const logN of [13, 14, 15])
  for (const throttle of [1, 4, 6]) {
    const r = await measure({
      options: { difficulty: 12, memory: { logN, bits: 0 } },
      count: 8,
      throttle,
      inline: true,
    });
    print(`${2 ** (logN - 10)} MiB  ${throttle}x slower  ${ms(quantile(r.solve, 0.5))}`);
  }

print("\nNative scrypt (OpenSSL): what a server verifies and a CPU farm computes");
const native = promisify(scrypt);
for (const logN of [13, 14, 15]) {
  const N = 2 ** logN;
  const alone = [];
  for (let i = 0; i < 20; i++) {
    const t = performance.now();
    await verifyMemoryWork({ ln: logN, k: 0 }, "x", String(i));
    alone.push(performance.now() - t);
  }
  const t = performance.now();
  const total = 200;
  await Promise.all(
    Array.from({ length: total }, (_, i) => native(`x:${i}`, "qgm1", 32, { N, r: 8, p: 1, maxmem: 2 ** 28 })),
  );
  const rate = (total / (performance.now() - t)) * 1000;
  print(
    `${2 ** (logN - 10)} MiB  one at a time ${ms(quantile(alone, 0.5))} ms  | all cores busy: ${rate.toFixed(0)}/s, ${(rate / availableParallelism()).toFixed(1)}/s per core`,
  );
}
await browser.close();
server.close();
