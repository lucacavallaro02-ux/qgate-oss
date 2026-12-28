// E2E: examples/node-express in Chromium with the real reCAPTCHA v2 test widget (Google's public
// test keys) and qGATE. Needs network access to www.google.com and www.gstatic.com.
// Run: npm run build -w packages/server && (cd examples/node-express && npm install) && (cd examples/e2e && npm install && npm test)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const PORT = 3417;
const BASE = `http://localhost:${PORT}`;
const exampleDir = new URL("../node-express/", import.meta.url);
// A regular desktop UA and no navigator.webdriver: qGATE (correctly) scores automation low.
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
let server;
let browser;

before(async () => {
  server = spawn(process.execPath, ["server.mjs"], {
    cwd: exampleDir,
    env: { ...process.env, PORT: String(PORT), QGATE_HOSTNAMES: "localhost" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("example did not start")), 15000);
    server.stderr.on("data", (d) => {
      if (String(d).includes(`localhost:${PORT}`)) {
        clearTimeout(t);
        resolve();
      }
    });
  });
  browser = await chromium.launch({ args: ["--disable-blink-features=AutomationControlled"] });
});

after(async () => {
  await browser?.close();
  server?.kill();
});

async function openForm() {
  const ctx = await browser.newContext({ userAgent: UA });
  const page = await ctx.newPage();
  const cspViolations = []; // collected from the first request on, including reCAPTCHA's own calls
  page.on("console", (m) => {
    if (/Content Security Policy/i.test(m.text())) cspViolations.push(m.text());
  });
  await page.goto(`${BASE}/`);
  return { ctx, page, cspViolations };
}

// Fills the form like a person and ticks the reCAPTCHA test checkbox (it always passes).
async function fillAndTick(page) {
  await page.getByLabel("Email").click();
  await page.keyboard.type("someone@example.com", { delay: 20 });
  await page.getByLabel("Password").click();
  await page.keyboard.type("correct horse battery", { delay: 20 });
  const frame = page.frameLocator('iframe[title="reCAPTCHA"]');
  await frame.locator("#recaptcha-anchor").click();
  await frame.locator('#recaptcha-anchor[aria-checked="true"]').waitFor({ timeout: 15000 });
  await page.waitForFunction(() => {
    const v = document.querySelector('input[name="qgate-response"]');
    return v instanceof HTMLInputElement && v.value.length > 20;
  });
  await page.waitForTimeout(1200); // a person takes at least a second
}

test("the form submits when reCAPTCHA and qGATE both pass; grecaptcha is untouched", async () => {
  const { ctx, page, cspViolations } = await openForm();
  try {
    await fillAndTick(page);
    const g = await page.evaluate(() => ({
      qgate: Object.keys(window.qgate).sort(),
      frozen: Object.isFrozen(window.qgate),
      grecaptchaResponse: window.grecaptcha.getResponse().length > 0,
      sameField: document.getElementsByName("g-recaptcha-response").length,
    }));
    assert.deepEqual(g.qgate, ["benchmark", "execute", "reset", "version"]);
    assert.equal(g.frozen, true);
    assert.equal(g.grecaptchaResponse, true);
    assert.equal(g.sameField, 1);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForSelector("#result");
    assert.equal(await page.getAttribute("#result", "data-ok"), "true", await page.textContent("#result"));
    assert.deepEqual(cspViolations, [], "the example CSP must not block reCAPTCHA or qGATE");
  } finally {
    await ctx.close();
  }
});

for (const [name, code] of [
  ["missing", /missing-input-response/],
  ["tampered", /invalid-input-response|bad-signature/],
]) {
  test(`a ${name} qgate-response is rejected even though reCAPTCHA passed`, async () => {
    const { ctx, page } = await openForm();
    try {
      await fillAndTick(page);
      await page.evaluate((mode) => {
        const el = document.querySelector('input[name="qgate-response"]');
        el.value = mode === "missing" ? "" : `${el.value.slice(0, -6)}AAAAAA`;
      }, name);
      await page.getByRole("button", { name: "Sign in" }).click();
      await page.waitForSelector("#result");
      assert.equal(await page.getAttribute("#result", "data-ok"), "false");
      assert.match(await page.textContent("#result"), code);
    } finally {
      await ctx.close();
    }
  });
}

test("a replayed qgate-response is rejected (single use)", async () => {
  const { ctx, page } = await openForm();
  try {
    await fillAndTick(page);
    const form = await page.evaluate(() => Object.fromEntries(new FormData(document.getElementById("login"))));
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForSelector("#result");
    assert.equal(await page.getAttribute("#result", "data-ok"), "true");
    const replay = await ctx.request.post(`${BASE}/login`, { form });
    assert.equal(replay.status(), 403);
    assert.match(await replay.text(), /timeout-or-duplicate/);
  } finally {
    await ctx.close();
  }
});

test("qgate.js never references grecaptcha, submit overrides or third-party hosts", () => {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed path in this repo
  const src = readFileSync(new URL("../../packages/server/browser/qgate.js", import.meta.url), "utf8");
  for (const bad of ["grecaptcha", "g-recaptcha-response", ".submit()", "requestSubmit", "google.com", "gstatic"])
    assert.ok(!src.includes(bad), bad);
  // preventDefault appears only in the two Worker onerror handlers (stops the error reaching the
  // console), never on a form or submit event.
  const uses = src.split("\n").filter((l) => l.includes("preventDefault") && !l.trim().startsWith("//"));
  assert.equal(uses.length, 2);
  for (const l of uses) assert.equal(l.trim(), "if (e && e.preventDefault) e.preventDefault();");
  assert.equal(src.match(/w\.onerror = function \(e\)/g)?.length, 2);
});
