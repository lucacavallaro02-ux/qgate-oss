# qGATE 2.0: threat model

Version 3.0, 2026-12-28 (security thread). Matches CONTRACT v2.1. Replaces v0.2, which modelled the hosted v1 service with accounts and billing.

## 1. System

qGATE 2.0 is a free, open source add-on that runs next to the reCAPTCHA a site already uses. There is no qGATE service, account or API key from us.

| Part | Runs on | Trust |
|---|---|---|
| `qgate.js` + `qgate-worker.js` | visitor's browser, served by the adopter | untrusted: anything it sends can be forged |
| `qgate` npm package (library, CLI, sidecar) | adopter's server | trusted, holds the adopter's secret |
| Website (`apps/site`) | GitHub Pages, static | public, no backend |
| Release pipeline (npm, GitHub releases, Pages) | GitHub Actions | trusted, must stay minimal |

Flow: the browser `GET`s a challenge from the adopter's endpoint (HMAC-authenticated, carries issue time, hostname, action, difficulty), solves the SHA-256 proof of work in a worker, and puts `qgate-response` into the form next to `g-recaptcha-response`. On submit the adopter's server calls `qgate.verify()` or `qgate.verifyWithRecaptcha()`.

## 2. Assets

1. The adopter's `QGATE_SECRET` (and optional ML-DSA-65 signing key).
2. The integrity of the adopter's accept/reject decision, especially the reCAPTCHA verdict next to it.
3. The integrity of what we publish: npm package, browser files, install snippets on the website.
4. The maintainer's personal data and internal documents (must stay out of the public repo).

## 3. Adversaries

A1 bots and AI agents solving challenges at scale, including GPU/ASIC SHA-256. A2 replaying a valid response. A3 supply chain: compromised dependency, maintainer account, npm token, CI workflow. A4 tampering with the website to push a malicious snippet. A5 a malicious visitor of the website. A6 an adopter who misconfigures the library.

## 4. Threats and controls

### T1. qGATE weakens the reCAPTCHA check (critical)
- `verifyWithRecaptcha()` returns success only if reCAPTCHA passed AND qGATE passed. No OR mode exists. Google unreachable means fail (closed).
- The widget never reads, wraps or replaces `window.grecaptcha`, its callbacks or `g-recaptcha-response`, never calls `preventDefault` and never re-submits. E2E test asserts `window.grecaptcha` is untouched.
- Review item: no code path, option or error lets a reCAPTCHA failure be overridden by a qGATE pass.

### T2. `failMode: "open"` is a bypass if misread (high, A6)
- `"open"` accepts only a **missing** `qgate-response` (empty or absent field), as a low score. A present but invalid, expired, replayed or malformed response always fails.
- Risk that stays: with `"open"`, a bot that simply omits the field gets the low score, so `"open"` gives no protection against a bot that knows qGATE is there. Docs say this in one sentence next to the option. Default is `"closed"`.
- Test: `"open"` + garbage, `"open"` + replayed, `"open"` + expired all fail.

### T3. Weak, leaked or reused secret (high, A6)
- `npx qgate keygen` uses the OS CSPRNG; `--out` writes with mode 0600 and refuses to overwrite.
- A missing or short (< 32 bytes) secret is a startup error. The library also refuses any secret that appears in the repo docs or examples (examples call `keygen` on first run).
- Rotation: `secrets: [new, old]` verifies both and issues with the first.
- The secret never reaches the browser; challenges are MACed, not encrypted, and contain no secret material.

### T4. Forged or tampered challenge and response
- Verify order: MAC (or ML-DSA signature) on the exact bytes first, constant time, then strict schema parse of the payload. Nothing attacker-controlled is parsed before the MAC check (except a size cap: response at most 4 KB).
- Hostname and action are inside the MACed challenge and compared with the server's own config and the `action` passed to `verify()`, never with client claims.

### T5. Replay (A2)
- Single use is enforced at `verify()` by `store.claim(key, ttl)` after the MAC check, so unauthenticated garbage cannot fill the store. The key is derived from the MACed challenge id.
- Expiry from the issue time inside the challenge (`challengeTtl` default 120 s).
- **`memoryStore()` is single process only.** Behind a load balancer or with several workers (PM2 cluster, serverless), a response can be replayed once per instance. Multi-instance deployments must use `redisStore` or `sqlStore`; the library logs a warning when it detects `NODE_ENV=production` with `memoryStore`.
- A serverless instance that restarts loses its `memoryStore`; the TTL bounds the replay window to 120 s.

### T6. PoW is a cost, not a proof of humanity (A1)
- SHA-256 runs far faster on GPUs/ASICs than in a phone's browser. qGATE raises the cost per attempt; it does not stop a funded attacker or an AI agent driving a real browser. Docs and site must not claim "unbreakable" or "even frontier models can't break it".
- Client signals (webdriver, headless, interactions) are forgeable. They can only lower a score; missing or malformed signals score as bot.
- The score uses the server-measured implied hash rate `(nonce+1)/elapsed`. An attacker can submit late to look slow; that only costs them time, which is the point of the layer.
- Challenges are cheap to fetch, so an attacker can pre-fetch and solve offline within the TTL; per-IP rate limits and adaptive difficulty bound this.

### T7. IP-based limits and `trustProxy` (A6)
- `escalation` (off by default) replaces the per-minute limits with work that keeps doubling over an hour per address and network, then a refusal. It can lock out people who share an address with a farm, and does not stop rotating residential addresses; `limits` (off by default) caps passes per e-mail or account instead, and can be used against the owner of that account. See [ESCALATION.md](ESCALATION.md).
- With `trustProxy: false` (default) the IP is the socket address. With `true`, the library takes the right-most untrusted entry of `X-Forwarded-For` as appended by the adopter's own proxy, never the left-most (client-controlled) one.
- Risk: `trustProxy: true` without a proxy lets any client choose its IP and dodge rate limits. Docs say so next to the option.

### T8. Hostname check on the challenge endpoint
- Browsers do not send `Origin` on a same-origin `GET`, so the endpoint falls back to `Host`, which the client also controls. The hostname check is therefore a configuration guard (one secret shared by several sites cannot mint challenges for each other through a misrouted endpoint), not an anti-bot control. `Sec-Fetch-Site` other than `same-origin`/`none` is refused, which stops other websites from using a visitor's browser as a solver.

### T9. DoS on the adopter's endpoint
- Issuing is one HMAC plus one counter increment. Verify does one MAC, one hash, one store call. Rate limit and adaptive difficulty per IP via `store.hit`, IPv6 counted per /64. Bodies capped before parsing.
- When the framework gives no client IP (and `trustProxy` is off), there is no per-IP limit at all and the library warns once: a shared "unknown" bucket would let one client lock out every visitor. Docs show how to pass `{ ip }` for each framework.
- `memoryStore` keeps replay claims and counters apart: counters can be evicted, live claims never; a full claim map fails closed.

### T10. Supply chain (A3)
- Runtime dependencies: `@noble/*` only, exact pins; no install scripts in our packages; `files` allow-list in `package.json`.
- npm publish only from the `release` workflow via npm trusted publishing (OIDC, no stored token), with provenance; the `release` environment requires the maintainer's approval; 2FA on GitHub and npm.
- Browser files ship with sha384 SRI values and a GitHub build provenance attestation; docs recommend self-hosting and show `integrity=` for the hosted copy.
- All GitHub Actions pinned by commit SHA; Dependabot with a 7-day cooldown; `npm audit signatures` in CI; gitleaks over the full history; Semgrep including GitHub Actions rules.

### T11. Website tampering and visitor attacks (A4, A5)
- Static export: no cookies, no storage of anything sensitive, no form that submits, no analytics, no third-party script, font, image or request.
- CSP via `<meta>` generated after the build (`apps/site/scripts/csp.mjs`): `default-src 'none'`, `script-src 'self'` + sha256 hashes of each inline script, `worker-src 'self'`, `connect-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`, `upgrade-insecure-requests`; `referrer` `no-referrer`. The same script fails the build on external origins, inline handlers, `javascript:` URLs, `<base>`, frames, posting forms, source maps and `.env` files.
- The demo runs entirely in the browser with a secret generated in the page and is labelled "demo only".
- Deploy only from `main` via `pages.yml` (build job `contents: read`; deploy job `pages: write`, `id-token: write`; no `pull_request_target`; no dependency cache on the deploy path).

### T12. Third-party fetches
- The website and the browser files make no third-party request, ever (checked by `csp.mjs` at build time and by the site's Playwright suite at run time).
- The one intended third-party fetch in the project is in CI: the `E2E (Playwright)` job loads Google's real reCAPTCHA v2 test widget from `www.google.com` and `www.gstatic.com` to prove qGATE works next to it. It runs only on GitHub's runners, with read-only permissions and no secrets; nothing it loads reaches the site or a release.

## 5. What GitHub Pages cannot do, stated plainly

- **No response headers.** So no `frame-ancestors`/`X-Frame-Options` (the site can be framed; accepted because the site has no action a visitor could be tricked into), no `Permissions-Policy`, no `Cross-Origin-Opener-Policy`, no CSP reporting.
- **Meta CSP limits:** `frame-ancestors`, `report-uri`/`report-to` and `sandbox` are ignored in `<meta>`; the tag only protects what comes after it, so `csp.mjs` puts it right after `<meta charset>` and checks nothing precedes it.
- **HSTS:** `*.github.io` is on the browser HSTS preload list, so the beta is HTTPS-only. A future custom domain gets "Enforce HTTPS" redirects but no HSTS header we control; the first visit can be downgraded unless the domain itself is preloaded (`.dev`/`.app` TLDs are preloaded as a whole).
- **Custom domain takeover:** verify the domain in GitHub account settings before adding the CNAME, and remove DNS records if Pages is ever turned off.
- **Free Pages needs a public repository** on a personal account.

## 6. Out of scope
The adopter's own application security and reCAPTCHA configuration; vulnerabilities in GitHub, npm or browsers themselves.
