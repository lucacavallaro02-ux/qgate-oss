import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// @axe-core/playwright pins its own playwright-core: same runtime object, different type copy.
type AxePage = ConstructorParameters<typeof AxeBuilder>[0]["page"];

const BASE = process.env.QGATE_BASE_PATH ?? "/qgate-oss";
const PAGES = ["", "docs/", "demo/", "security/", "privacy/"];
const LOCALES = ["en", "it", "ar", "ja"];

/** Records console errors, CSP violations and every request that leaves the site's origin. */
function watch(page: Page) {
  const problems: string[] = [];
  page.on("console", (m) => m.type() === "error" && problems.push(`console: ${m.text()}`));
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  page.on("request", (r) => {
    if (!r.url().startsWith("http://127.0.0.1:4173/")) problems.push(`external: ${r.url()}`);
  });
  return problems;
}

for (const locale of LOCALES) {
  for (const path of PAGES) {
    test(`${locale}/${path}: no errors, no external requests, no axe violations`, async ({ page }) => {
      const problems = watch(page);
      await page.goto(`${locale}/${path}`);
      await page.waitForLoadState("networkidle");
      await expect(page.locator("html")).toHaveAttribute("lang", /./);
      expect(await page.locator('meta[http-equiv="Content-Security-Policy"]').count()).toBe(1);
      const axe = await new AxeBuilder({ page: page as unknown as AxePage })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
      expect(problems).toEqual([]);
    });
  }
}

test("Arabic is right-to-left", async ({ page }) => {
  await page.goto("ar/");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
});

test("the root redirects to the visitor's language", async ({ browser }) => {
  const ctx = await browser.newContext({ locale: "it-IT" });
  const page = await ctx.newPage();
  await page.goto(`http://127.0.0.1:4173${BASE}/`);
  await page.waitForURL((u) => u.pathname === `${BASE}/it/`);
  await ctx.close();
});

test("no sign-in, pricing or dashboard anywhere in the header", async ({ page }) => {
  await page.goto("en/");
  const header = page.locator("header").first();
  await expect(header).not.toContainText(/sign in|log in|pricing|dashboard/i);
  await expect(header.getByRole("link", { name: /github/i }).first()).toHaveAttribute(
    "href",
    /^https:\/\/github\.com\//,
  );
});

test("demo: the checkbox solves and verifies in the browser under the CSP", async ({ page }) => {
  const problems = watch(page);
  await page.goto("en/demo/");
  await page.getByRole("checkbox").first().click();
  await expect(page.getByText(/verified|valid/i).first()).toBeVisible({ timeout: 30_000 });
  expect(problems).toEqual([]);
});

test("demo: the device benchmark runs with the published qgate.js", async ({ page }) => {
  const problems = watch(page);
  await page.goto("en/demo/");
  await page.getByRole("button", { name: /run the test/i }).click();
  await expect(page.getByText(/hashes per second/i).first()).toBeVisible();
  await expect
    .poll(async () => page.evaluate(() => typeof (window as { qgate?: unknown }).qgate), { timeout: 15_000 })
    .toBe("object");
  expect(problems).toEqual([]);
});
