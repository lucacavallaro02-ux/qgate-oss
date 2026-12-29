import { REPO_NAME, REPO_URL } from "./site";

// Owner: FRONTEND. The install examples shown on the site, matching packages/server/README.md.

/** Version of the browser files this site publishes under /widget/<version>/ (with SRI values). */
export const WIDGET_VERSION = "2.0.0";

/** Lines a site already has for reCAPTCHA: shown unchanged. */
export const RECAPTCHA_LINES = [
  '<script src="…/recaptcha/api.js" async defer></script>',
  '<form action="/login" method="post">',
  '<div class="g-recaptcha" data-sitekey="…"></div>',
];

/** What qGATE adds next to each of them. */
export const QGATE_LINES = [
  '<script src="/qgate/qgate.js" data-endpoint="/qgate/challenge" defer></script>',
  '<form action="/login" method="post" data-qgate data-qgate-action="login">',
  "<!-- unchanged: qGATE adds a hidden qgate-response field -->",
];

export const SNIPPET_KEYGEN = `npx qgate keygen
# QGATE_SECRET=…   store it as an environment variable, never in your code`;

// Not "npm install qgate": until the package is published by the project, that name on npm is not ours.
export const SNIPPET_INSTALL = `git clone ${REPO_URL}.git
npm install ./${REPO_NAME}/packages/server   # the "qgate" package, until its npm release`;

export const SNIPPET_ENDPOINT = `// qgate.js (shared)
import { createQgate, memoryStore } from "qgate";

export const qgate = createQgate({
  secret: process.env.QGATE_SECRET,             // from \`npx qgate keygen\`
  hostnames: ["example.com", "www.example.com"],
  store: memoryStore(),                          // redisStore(client) with more than one instance
});

// Next.js route handler: app/qgate/challenge/route.ts
// (behind a proxy, pass the client IP: qgate.challengeHandler(req, { ip }))
export const GET = qgate.challengeHandler;

// Express
app.get("/qgate/challenge", qgate.node.challengeHandler);`;

export const SNIPPET_HTML = `<script src="…/recaptcha/api.js" async defer></script>   <!-- your reCAPTCHA tag, unchanged -->
<script src="/qgate/qgate.js" data-endpoint="/qgate/challenge" defer></script>

<form action="/login" method="post" data-qgate data-qgate-action="login">
  <input name="email" type="email" autocomplete="email" required>
  <input name="password" type="password" autocomplete="current-password" required>
  <div class="g-recaptcha" data-sitekey="…"></div>   <!-- unchanged -->
  <button>Sign in</button>
</form>`;

export const SNIPPET_VERIFY = `app.post("/login", async (req, res) => {
  const result = await qgate.verifyWithRecaptcha({
    qgateResponse: req.body["qgate-response"],
    recaptchaResponse: req.body["g-recaptcha-response"],
    recaptchaSecret: process.env.RECAPTCHA_SECRET,
    remoteip: req.ip,
    action: "login",
  });
  if (!result.success) return res.status(400).send("Verification failed");
  // … sign the user in
});`;

export const SNIPPET_RESULT = `{
  "success": true,
  "qgate": {
    "success": true,
    "score": 0.9,
    "action": "login",
    "hostname": "example.com",
    "challenge_ts": "2026-12-28T10:15:00Z",
    "error-codes": []
  },
  "recaptcha": { "success": true, "...": "…" }
}`;

export const SNIPPET_SIDECAR = `QGATE_SECRET=… QGATE_HOSTNAMES=example.com npx qgate serve --port 8787
# reverse proxy: /qgate/*  ->  127.0.0.1:8787 (the sidecar listens on localhost only)`;

export const SNIPPET_PHP = `<?php
$ch = curl_init("127.0.0.1:8787/verify");   // the local sidecar, plain HTTP on localhost
curl_setopt_array($ch, [
  CURLOPT_POST => true,
  CURLOPT_POSTFIELDS => http_build_query([
    "response" => $_POST["qgate-response"] ?? "",
    "remoteip" => $_SERVER["REMOTE_ADDR"],
    "action"   => "login",
  ]),
  CURLOPT_RETURNTRANSFER => true,
]);
$qgate = json_decode(curl_exec($ch), true);
// accept only if $qgate["success"] and your reCAPTCHA check both pass`;

export const SNIPPET_PYTHON = `import http.client, json, urllib.parse

conn = http.client.HTTPConnection("127.0.0.1", 8787, timeout=3)   # the local sidecar
conn.request("POST", "/verify", urllib.parse.urlencode({
    "response": request.form.get("qgate-response", ""),
    "remoteip": request.remote_addr,
    "action": "login",
}), {"Content-Type": "application/x-www-form-urlencoded"})
qgate = json.loads(conn.getresponse().read())
# accept only if qgate["success"] and your reCAPTCHA check both pass`;

export const SNIPPET_SCALE = `import { createQgate, redisStore } from "qgate";
import Redis from "ioredis";

const qgate = createQgate({ secret, hostnames, store: redisStore(new Redis(process.env.REDIS_URL)) });`;

export const SNIPPET_FAILMODE = `createQgate({ secret, hostnames, failMode: "closed" }); // default: a missing response fails
createQgate({ secret, hostnames, failMode: "open" });   // a missing response passes with a low score`;

export const ERROR_CODES = [
  "missing-input-response",
  "invalid-input-response",
  "bad-signature",
  "timeout-or-duplicate",
  "hostname-mismatch",
  "action-mismatch",
  "insufficient-work",
  "rate-limited",
  "low-score",
  "limit-exceeded",
  "recaptcha-failed",
  "recaptcha-unreachable",
];

/** Submitting before the proof of work is done (same note as packages/server/README.md). */
export const SNIPPET_EARLY_HTML = `<!-- 1. Keep the button disabled until qGATE is ready (the event bubbles from the form). -->
<button type="submit" disabled>Sign in</button>
<script src="/js/enable-submit.js" defer></script>`;

export const SNIPPET_EARLY_JS = `// /js/enable-submit.js (same origin, so it works under script-src 'self')
document.addEventListener("qgate:ready", (e) => {
  e.target.querySelector("button[type=submit]")?.removeAttribute("disabled");
});`;

export const SNIPPET_EARLY_AJAX = `// 2. AJAX forms, reCAPTCHA v3 or invisible: wait for the value, then send.
form.addEventListener("submit", async (e) => {
  e.preventDefault(); // your own handler; qgate.js never does this
  await qgate.execute(form); // resolves once qgate-response is filled
  await fetch(form.action, { method: "POST", body: new FormData(form) });
});`;

export const SNIPPET_EARLY_LOAD = `<script src="/qgate/qgate.js" data-endpoint="/qgate/challenge" data-start="load" defer></script>`;
