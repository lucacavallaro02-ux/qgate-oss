// qGATE next to reCAPTCHA v2, Express. Run: npm install && npm start, then open http://localhost:3000
// The reCAPTCHA keys below are Google's PUBLIC TEST KEYS (always pass, show a warning banner).
// Replace them with your own; qGATE's secret is generated locally on first run (.env.qgate).
import express from "express";
import { createRequire } from "node:module";
import { createQgate } from "qgate";
import { loadQgateEnv } from "../shared/env.mjs";

loadQgateEnv();
const PORT = Number(process.env.PORT ?? 3000);
const RECAPTCHA_SITE_KEY = process.env.RECAPTCHA_SITE_KEY ?? "6LeIxAcTAAAAAJcZVRqyHh71UMIEGNQ_MXjiZKhI"; // Google test key
const RECAPTCHA_SECRET = process.env.RECAPTCHA_SECRET ?? "6LeIxAcTAAAAAGG-vFI1TnRWxMZNFuojJ4WifJWe"; // Google test key
const usingTestKeys = !process.env.RECAPTCHA_SECRET;

const qgate = createQgate({
  secret: process.env.QGATE_SECRET,
  hostnames: (process.env.QGATE_HOSTNAMES ?? "localhost,127.0.0.1").split(","),
  // Default store is memoryStore(): fine for this single process. Use redisStore() with several.
});

const app = express();
app.disable("x-powered-by");
app.use((_req, res, next) => {
  // A strict CSP still works: qGATE needs only 'self' for its script, worker and fetch.
  res.set(
    "content-security-policy",
    "default-src 'self'; script-src 'self' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/; frame-src https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/; connect-src 'self' https://www.google.com/recaptcha/; img-src 'self' https://www.gstatic.com/recaptcha/; worker-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'",
  );
  next();
});

// 1) The two browser files, served from your own origin.
const require = createRequire(import.meta.url);
app.get("/qgate/qgate.js", (_req, res) => res.type("js").sendFile(require.resolve("qgate/browser/qgate.js")));
app.get("/qgate/qgate-worker.js", (_req, res) =>
  res.type("js").sendFile(require.resolve("qgate/browser/qgate-worker.js")),
);

// 2) The challenge endpoint.
app.get("/qgate/challenge", qgate.node.challengeHandler);

// Error codes this example can show, as fixed strings (see the README of the qgate package).
const KNOWN_CODES = Object.freeze([
  "action-mismatch",
  "bad-request",
  "bad-signature",
  "challenge-expired",
  "duplicate-challenge",
  "hostname-mismatch",
  "insufficient-work",
  "invalid-challenge",
  "invalid-input-response",
  "invalid-input-secret",
  "low-score",
  "missing-input-response",
  "missing-input-secret",
  "rate-limited",
  "recaptcha-failed",
  "recaptcha-unreachable",
  "timeout-or-duplicate",
  "wrong-hostname",
]);
const REJECTED_HEAD = '<h1>Rejected</h1><p id="result" data-ok="false">';
const REJECTED_TAIL = '</p><p><a href="/">Back</a></p>';
const WELCOME = '<h1>Welcome</h1><p id="result" data-ok="true">reCAPTCHA and qGATE both passed.</p>';

const page = (body) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>qGATE + reCAPTCHA (Express example)</title></head>
<body>
${body}
</body></html>`;

app.get("/", (_req, res) => {
  res.send(
    page(`<h1>Sign in</h1>
<form id="login" action="/login" method="post" data-qgate-action="login">
  <p><label>Email <input name="email" type="email" required autocomplete="username"></label></p>
  <p><label>Password <input name="password" type="password" required autocomplete="current-password"></label></p>
  <!-- your existing reCAPTCHA, unchanged -->
  <div class="g-recaptcha" data-sitekey="${RECAPTCHA_SITE_KEY}"></div>
  <p><button type="submit">Sign in</button></p>
</form>
<script src="https://www.google.com/recaptcha/api.js" async defer></script>
<!-- the only line qGATE adds to the page -->
<script src="/qgate/qgate.js" data-endpoint="/qgate/challenge" defer></script>`),
  );
});

// 3) Verify both on the form's POST: success only if reCAPTCHA AND qGATE pass.
app.post("/login", express.urlencoded({ extended: false, limit: "16kb" }), async (req, res) => {
  const result = await qgate.verifyWithRecaptcha({
    qgateResponse: req.body["qgate-response"],
    recaptchaResponse: req.body["g-recaptcha-response"],
    recaptchaSecret: RECAPTCHA_SECRET,
    remoteip: req.ip,
    action: "login",
    // Google's test keys report hostname "testkey.google.com"; keep the check on with real keys.
    checkRecaptchaHostname: !usingTestKeys,
  });
  if (!result.success) {
    // Only fixed strings reach the HTML: each code is looked up in a table, never echoed.
    const codes = [];
    for (const known of KNOWN_CODES) if (result["error-codes"].includes(known)) codes.push(known);
    if (codes.length === 0) codes.push("other-error");
    res.status(403).send(page(REJECTED_HEAD + codes.join(", ") + REJECTED_TAIL));
    return;
  }
  // ...your real login logic goes here...
  res.send(page(WELCOME));
});

app.listen(PORT, () => console.warn(`qgate example: http://localhost:${PORT}`));
