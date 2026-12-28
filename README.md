# qGATE

**A free, open source add-on that runs next to the reCAPTCHA you already use.**

qGATE adds a second, independent check to your forms: a small proof-of-work that the visitor's
browser solves in the background, verified on **your own server** with **keys you generate yourself**.
It does not replace reCAPTCHA and never touches it: your reCAPTCHA markup, callbacks and
server check stay exactly as they are. qGATE adds one hidden field and one verification call.

- **No account, no API key to request, no service to depend on.** Everything runs on your site.
- **Free and open source** under the [Apache-2.0 license](LICENSE).
- **Quantum-safe primitives.** HMAC-SHA-256 with 256-bit keys for challenges; optional ML-DSA-65
  (NIST FIPS 204) signed tokens when the service that checks forms is not the one that issues challenges.
- **Small.** About 6 KB gzip for the browser script, plus a 3 KB worker. No cookies, no storage,
  no third-party requests.

> Status: **beta.** Not yet published to npm; install from this repository for now.

## How it works

1. Your page loads `qgate.js` from your own origin. When the visitor starts filling the form,
   the script fetches a challenge from your server and solves it in a Web Worker.
2. The solution goes into a hidden `qgate-response` field of the same form that carries
   `g-recaptcha-response`.
3. Your form handler verifies **both**: reCAPTCHA with Google, as today, and qGATE locally.
   The submission is accepted only if both pass.

## Quick start (Node.js)

```bash
npx qgate keygen --out .env.qgate   # writes QGATE_SECRET with mode 0600; keep it out of git
```

```html
<script src="/qgate/qgate.js" data-endpoint="/qgate/challenge" defer></script>

<form action="/login" method="post" data-qgate data-qgate-action="login">
  ...
  <div class="g-recaptcha" data-sitekey="..."></div>
  <!-- unchanged -->
  <button>Sign in</button>
</form>
```

```js
import { createQgate } from "qgate";

const qgate = createQgate({ secret: process.env.QGATE_SECRET, hostnames: ["example.com"] });

app.get("/qgate/challenge", qgate.node.challengeHandler);

app.post("/login", async (req, res) => {
  const result = await qgate.verifyWithRecaptcha({
    qgateResponse: req.body["qgate-response"],
    recaptchaResponse: req.body["g-recaptcha-response"],
    recaptchaSecret: process.env.RECAPTCHA_SECRET,
    remoteip: req.ip,
    action: "login",
  });
  if (!result.success) return res.status(400).send("Verification failed");
  // ... continue as before
});
```

PHP, Python and other stacks run the bundled sidecar (`npx qgate serve`) and call its local
`/verify` endpoint. Full guide and runnable examples: [`packages/server/README.md`](packages/server/README.md)
and [`examples/`](examples/).

## What qGATE is not

Proof-of-work raises the **cost** of each automated attempt and lets your server see how fast it
was solved; it is not proof that a human is present. A determined attacker with GPUs or many
machines can still pay that cost. That is why qGATE works **alongside** reCAPTCHA, not instead of
it. The limits are written down in the [threat model](docs/THREAT_MODEL.md).

## Repository layout

| Path                | What                                                              |
| ------------------- | ----------------------------------------------------------------- |
| `packages/protocol` | challenge, proof-of-work and token primitives                     |
| `packages/server`   | the `qgate` package: server library, CLI, sidecar, browser files  |
| `packages/security` | locale helpers shared by the website                              |
| `apps/site`         | the project website (static export, published with GitHub Pages)  |
| `examples/`         | Express, Next.js, PHP and Python integrations with reCAPTCHA      |
| `docs/`             | threat model, security baseline, whitepaper, contributor contract |

## Development

```bash
npm ci
npm run check                      # typecheck, lint, format, all tests
npm run build -w apps/site         # static site in apps/site/out
```

Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). Report vulnerabilities
privately as described in [SECURITY.md](SECURITY.md).

qGATE is an independent project, not affiliated with or endorsed by Google. reCAPTCHA is a
trademark of Google LLC.
