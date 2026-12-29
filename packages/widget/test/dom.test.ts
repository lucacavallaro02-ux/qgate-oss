import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { fromB64url } from "@qgate/protocol";
import { createQgate } from "../../server/src/index.ts";
import { generateSecret } from "../../server/src/keys.ts";

// eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed test fixture path
const QGATE_JS = readFileSync(new URL("../../server/browser/qgate.js", import.meta.url), "utf8");

const windows: { close(): void }[] = [];
after(() => {
  for (const w of windows) w.close();
});

type Handler = (req: Request) => Promise<Response>;

function page(body: string, scriptAttrs = 'data-endpoint="/qgate/challenge"', handler?: Handler) {
  const server = createQgate({ secret: generateSecret(), hostnames: ["example.com"], difficulty: 12 });
  const calls: string[] = [];
  const grecaptcha = { render() {}, execute() {}, getResponse: () => "g" };
  const dom = new JSDOM(`<!doctype html><body>${body}</body>`, {
    url: "https://example.com/login",
    runScripts: "dangerously",
    beforeParse(w) {
      Object.assign(w, { TextEncoder, grecaptcha });
      (w as unknown as { fetch: typeof fetch }).fetch = (async (url: string) => {
        calls.push(url);
        return (handler ?? server.challengeHandler)(
          new Request(url, { headers: { host: "example.com", "sec-fetch-site": "same-origin" } }),
        );
      }) as typeof fetch;
    },
  });
  windows.push(dom.window);
  const s = dom.window.document.createElement("script");
  for (const m of scriptAttrs.matchAll(/([\w-]+)="([^"]*)"/g)) s.setAttribute(m[1] ?? "", m[2] ?? "");
  s.textContent = QGATE_JS;
  dom.window.document.body.appendChild(s);
  return { dom, w: dom.window, calls, server, grecaptcha };
}

const FORM = `<form id="f" action="/login" method="post"><input name="user"><div class="g-recaptcha" data-sitekey="x"></div><button>Go</button></form>`;
const until = (ev: string, el: EventTarget) => new Promise<Event>((r) => el.addEventListener(ev, r, { once: true }));

test("attaches next to reCAPTCHA: hidden field, solved on first focus, verifies on the server", async () => {
  const { w, server, calls } = page(FORM);
  const form = w.document.getElementById("f") as HTMLFormElement;
  const input = form.querySelector('input[name="qgate-response"]') as HTMLInputElement;
  assert.ok(input);
  assert.equal(input.type, "hidden");
  assert.equal(input.value, "");
  assert.equal(calls.length, 0, "nothing happens before the user touches the form");
  const ready = until("qgate:ready", form);
  form.querySelector("input")?.dispatchEvent(new w.FocusEvent("focusin", { bubbles: true }));
  await ready;
  assert.equal(calls.length, 1);
  assert.match(calls[0] ?? "", /^https:\/\/example\.com\/qgate\/challenge\?action=default$/);
  const decoded = JSON.parse(new TextDecoder().decode(fromB64url(input.value))) as { c: string; n: string; s: unknown };
  assert.match(decoded.n, /^\d+$/);
  assert.deepEqual(Object.keys(decoded.s as object).sort(), ["headless", "interactions", "webdriver"]);
  await new Promise((r) => setTimeout(r, 1100));
  const v = await server.verify(input.value);
  assert.equal(v.success, true, JSON.stringify(v));
});

test("never touches grecaptcha or the submit flow; the only new global is window.qgate", async () => {
  const { w, grecaptcha } = page(FORM);
  const before = { ...grecaptcha };
  assert.equal((w as unknown as { grecaptcha: unknown }).grecaptcha, grecaptcha);
  assert.deepEqual({ ...grecaptcha }, before);
  assert.equal(typeof (w as unknown as { qgate: unknown }).qgate, "object");
  assert.ok(Object.isFrozen((w as unknown as { qgate: object }).qgate));
  assert.equal((w as unknown as Record<string, unknown>).qgateCore, undefined);
  const form = w.document.getElementById("f") as HTMLFormElement;
  const ev = new w.Event("submit", { bubbles: true, cancelable: true });
  form.dispatchEvent(ev);
  assert.equal(ev.defaultPrevented, false);
});

test("execute() resolves the value; action comes from data-qgate-action and is validated", async () => {
  const { w, calls } = page(
    `<form data-qgate data-qgate-action="login"><input name="x"></form><form id="bad" data-qgate data-qgate-action="no spaces!"></form>`,
  );
  const q = (w as unknown as { qgate: { execute(f?: unknown): Promise<string> } }).qgate;
  const v = await q.execute();
  assert.ok(v.length > 20);
  assert.match(calls[0] ?? "", /action=login$/);
  await q.execute(w.document.getElementById("bad"));
  assert.match(calls[1] ?? "", /action=default$/);
});

test("cross-origin or javascript: endpoints are refused without any request", async () => {
  for (const ep of ["https://evil.example/qgate", "//evil.example/x", "javascript:alert(1)"]) {
    const { w, calls } = page(FORM, `data-endpoint="${ep}"`);
    const q = (w as unknown as { qgate: { execute(): Promise<string> } }).qgate;
    await assert.rejects(q.execute());
    assert.equal(calls.length, 0, ep);
  }
});

test("data-start=load solves immediately; the source has no eval, innerHTML or console logging", async () => {
  const { w, calls } = page(FORM, 'data-endpoint="/qgate/challenge" data-start="load"');
  await until("qgate:ready", w.document.getElementById("f") as HTMLFormElement);
  assert.equal(calls.length, 1);
  for (const f of ["qgate.js", "qgate-worker.js"]) {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed test fixture path
    const src = readFileSync(new URL(`../../server/browser/${f}`, import.meta.url), "utf8");
    for (const bad of [
      "eval(",
      "new Function",
      "innerHTML",
      "insertAdjacentHTML",
      "document.write",
      "console.",
      "cssText",
      "localStorage",
      "document.cookie",
    ])
      assert.ok(!src.includes(bad), `${f} contains ${bad}`);
  }
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Api = { qgate: { execute(): Promise<string> } };

test("a submit that leaves the page asks for one challenge; one that stays gets a fresh value", async () => {
  const { w, calls } = page(FORM);
  const form = w.document.getElementById("f") as HTMLFormElement;
  const q = (w as unknown as Api).qgate;
  const first = await q.execute();
  form.dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true }));
  await wait(500);
  assert.equal(calls.length, 1, "the page may be about to go away");
  assert.notEqual(await q.execute(), first, "a used value is never handed out again");
  assert.equal(calls.length, 2);
  const ready = until("qgate:ready", form);
  form.dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true }));
  await ready;
  assert.equal(calls.length, 3, "still open after a few seconds: renewed without being asked");
});

test("a page nobody touches for half an hour stops asking, until somebody is back", async () => {
  const { w, calls } = page(FORM);
  const timers: { run: () => void; ms: number }[] = [];
  Object.assign(w, { setTimeout: (run: () => void, ms: number) => timers.push({ run, ms }) });
  const now = w.Date.now;
  await (w as unknown as Api).qgate.execute();
  const renewal = timers.find((t) => t.ms > 60_000);
  assert.ok(renewal);
  w.Date.now = () => now() + 31 * 60_000;
  renewal.run();
  assert.equal(calls.length, 1);
  w.document.dispatchEvent(new w.Event("pointermove", { bubbles: true }));
  assert.equal(calls.length, 2);
});

test("a refused request reports when to come back", async () => {
  const refuse: Handler = async () =>
    new Response('{"error":"rate-limited"}', { status: 429, headers: { "retry-after": "90" } });
  const { w } = page(FORM, 'data-endpoint="/qgate/challenge"', refuse);
  const failed = until("qgate:error", w.document.getElementById("f") as HTMLFormElement);
  await assert.rejects((w as unknown as Api).qgate.execute());
  assert.deepEqual({ ...((await failed) as CustomEvent<object>).detail }, { code: "rate-limited", retryAfter: 90 });
});
