# qgate

Free, open source proof-of-work add-on that runs **next to the reCAPTCHA you already use**.
It does not replace reCAPTCHA and never touches it. Everything runs on your own server with keys
you generate yourself: no account, no API key to request, no qGATE service in between.

- **Browser:** `qgate.js` (+ `qgate-worker.js`), about 9 KB gzip in total, served from your origin.
  It solves a SHA-256 proof of work in a Web Worker and writes a hidden `qgate-response` field.
- **Server:** issues challenges and verifies `qgate-response`, alone or together with Google's
  siteverify in one call. Optional ML-DSA-65 (FIPS 204) pass tokens for split deployments.

## What it is, and what it is not

qGATE makes every form submission cost CPU time and adds server-measured signals (implied hash
rate, time to submit) to reCAPTCHA's. It raises the cost of automated abuse; it is **not** proof
that a human is there. A GPU or native solver computes a challenge quickly, a patient bot can wait,
and browser signals can be forged (they can only lower the score). Use it as an extra layer.

## Install

```sh
npm install qgate          # beta: until it is published, build it from this repo (npm run build -w packages/server)
npx qgate keygen --out .env.qgate   # QGATE_SECRET from the OS CSPRNG; mode 0600; never commit it
```

## 1. Server (Node >= 20, Bun, Deno, Workers)

```js
import { createQgate, redisStore } from "qgate";

const qgate = createQgate({
  secret: process.env.QGATE_SECRET,            // "new,old" while rotating
  hostnames: ["example.com", "www.example.com"], // or "*.example.com"
  // store: redisStore(redis),                 // REQUIRED with more than one instance
});

// Challenge endpoint (same origin). Express / node:http:
app.get("/qgate/challenge", qgate.node.challengeHandler);
// Web standard (Next.js route, Hono, Bun, Deno): pass the client IP if your framework has it
export const GET = (req) => qgate.challengeHandler(req, { ip });

// In your existing form handler, instead of calling Google yourself:
const r = await qgate.verifyWithRecaptcha({
  qgateResponse: body["qgate-response"],
  recaptchaResponse: body["g-recaptcha-response"],
  recaptchaSecret: process.env.RECAPTCHA_SECRET,
  remoteip: ip,
  action: "login",
});
if (!r.success) return reject(r["error-codes"]);
```

Or keep your own Google call and use `await qgate.verify(body["qgate-response"], { action: "login" })`,
which answers in reCAPTCHA's shape: `{ success, score, action, hostname, challenge_ts, "error-codes" }`.

## 2. Browser

Serve `node_modules/qgate/browser/qgate.js` and `qgate-worker.js` from the same folder of your site,
then add one tag. Forms containing `.g-recaptcha`, and forms with `data-qgate`, are picked up.

```html
<form action="/login" method="post" data-qgate-action="login">
  ...
  <div class="g-recaptcha" data-sitekey="..."></div>   <!-- unchanged -->
</form>
<script src="https://www.google.com/recaptcha/api.js" async defer></script>  <!-- unchanged -->
<script src="/qgate/qgate.js" data-endpoint="/qgate/challenge" defer></script>
```

Solving starts on the first interaction with the form (`data-start="load"` to start at once). qGATE
never reads or wraps `window.grecaptcha`, never calls `preventDefault` and never re-submits: if the
value is not ready at submit, the field is empty and your server's `failMode` decides.
JS API: `qgate.execute(form?)` (e.g. before `grecaptcha.execute()` with v3 or invisible),
`qgate.reset(form?)`, `qgate.benchmark(ms?)`. Events on the form: `qgate:ready`, `qgate:error`.
CSP: qGATE itself needs only `script-src 'self'`, `connect-src 'self'` and `worker-src 'self'`.
reCAPTCHA needs its own sources too; the examples use this policy, which the E2E test checks for
violations:

```
default-src 'self'; script-src 'self' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/;
frame-src https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/;
connect-src 'self' https://www.google.com/recaptcha/; img-src 'self' https://www.gstatic.com/recaptcha/;
worker-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'
```

### Submitting before the proof of work is done

If the user submits before the value is ready, `qgate-response` is empty and the server answers
`missing-input-response` (with the default `failMode: "closed"`). At the default difficulty this
is rare, because solving starts at the first interaction with the form, but on slow phones or with
autofill it can happen. qGATE never blocks or replays a submit for you, so pick one of these:

```html
<!-- 1. Keep the button disabled until qGATE is ready (the event bubbles from the form). -->
<button type="submit" disabled>Sign in</button>
<script src="/js/enable-submit.js" defer></script>
```

```js
// /js/enable-submit.js (same origin, so it works under script-src 'self')
document.addEventListener("qgate:ready", (e) => {
  e.target.querySelector("button[type=submit]")?.removeAttribute("disabled");
});
```

```js
// 2. AJAX forms, reCAPTCHA v3 or invisible: wait for the value, then send.
form.addEventListener("submit", async (e) => {
  e.preventDefault(); // your own handler; qgate.js never does this
  await qgate.execute(form); // resolves once qgate-response is filled
  await fetch(form.action, { method: "POST", body: new FormData(form) });
});
```

Add `data-start="load"` to the script tag to start solving as soon as the page loads.

## Decision rule and failMode

`verifyWithRecaptcha` succeeds only if **reCAPTCHA passes AND qGATE passes** (score >= `minQgateScore`,
default 0.5). A failing reCAPTCHA always fails. Google unreachable fails (closed).

- `failMode: "closed"` (default): a missing `qgate-response` fails.
- `failMode: "open"`: a **missing** `qgate-response` (the script could not load or was not ready)
  is accepted at the minimum score, and `verifyWithRecaptcha` then lets **reCAPTCHA alone decide**,
  even though that score is below `minQgateScore`. An invalid, tampered, expired or replayed value
  always fails. Choose "open" only if keeping reCAPTCHA-only behaviour during a qGATE outage matters
  more to you than the extra layer.

## Options

| Option | Default | Meaning |
|---|---|---|
| `secret` / `secrets` | required | >= 32 random bytes, base64url. Published example values and low-entropy keys are refused. |
| `hostnames` | required | allow-list, checked against `Origin`, then `Host` |
| `store` | `memoryStore()` | single use + counters. **One process only**; use `redisStore(client)` (ioredis or node-redis) or `sqlStore({ query, dialect })` with more than one instance |
| `difficulty` | 18 | leading zero bits, 12..22; +2/+4/+6 per IP above 30/120/600 challenges a minute, 429 above 1200 |
| `challengeTtl` | 120 s | 30..600 |
| `escalation` | off | `{}` replaces the per-minute limits: work keeps doubling per address and network over an hour, then 429. See [ESCALATION.md](https://github.com/lucacavallaro02-ux/qgate-oss/blob/main/docs/ESCALATION.md) |
| `limits` | off | `{ email: { max: 3, windowSeconds: 86400 } }`: passes per value given as `limitBy: { email }` to `verify`, `verifyWithRecaptcha` or `verifyToken`; then `limit-exceeded` |
| `maxHashRate` | 20 000 000 | implied H/s above which the score drops by 0.5 |
| `minHumanMs` | 1000 | faster than this from challenge to verification: -0.3 |
| `trustProxy` | false | `true`/number of proxies: client IP from X-Forwarded-For counted from the right |
| `failMode` | "closed" | see above |
| `tokens` | off | `{ signingKeys }` from `npx qgate keygen --tokens`: enables `answerHandler` (POST) and ML-DSA-65 tokens |

Without a client IP (no `{ ip }`, no `trustProxy`) per-IP limits are off and a warning is logged once.

## Non-Node backends: the sidecar

```sh
QGATE_SECRET=... QGATE_HOSTNAMES=example.com npx qgate serve --port 8787
```

Route `/qgate/*` to it from nginx/Caddy; call `POST http://127.0.0.1:8787/verify` with
`response=<qgate-response>&action=login` from PHP, Python, Ruby... It answers like Google's siteverify.
`/verify` accepts only loopback callers unless `QGATE_VERIFY_SECRET` is set. `REDIS_URL` for more
than one sidecar. `QGATE_ESCALATION='{}'` and `QGATE_LIMITS='{"email":{"max":3,"windowSeconds":86400}}'` turn on
the options of the same name; then add `remoteip=<client IP>` and `limit_email=<address>` to `/verify`, after
reCAPTCHA has passed. See `examples/php` and `examples/python-flask`.

## Key rotation

`npx qgate keygen --rotate --from .env.qgate --out .env.qgate.new` writes `QGATE_SECRET=new,old`:
new challenges use the new key, open ones still verify. Drop `,old` after `challengeTtl`.

## Token mode (optional)

For setups where the service that checks the form is not the one that issues challenges:
`tokens: { signingKeys: process.env.QGATE_SIGNING_KEYS }`, route `POST /qgate/answer` to
`qgate.answerHandler`, add `data-answer="/qgate/answer"` to the script tag, and verify with
`createTokenVerifier({ publicKeys: process.env.QGATE_PUBLIC_KEYS, hostnames, store })`, which needs
only the public key.

License: Apache-2.0.
