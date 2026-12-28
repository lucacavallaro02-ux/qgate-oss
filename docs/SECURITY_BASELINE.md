# qGATE 2.0: security baseline

Version 2.0, 2026-12-28 (security thread). Binding rules for every v2 change. Reasons are in `docs/THREAT_MODEL.md` (v3). v1 rules (sessions, CSRF, billing) no longer apply.

## Server library (`packages/server`, npm `qgate`)

1. Combination with reCAPTCHA is AND only. `recaptcha.success === false` returns failure under every option. Google unreachable is a failure.
2. `failMode: "open"` accepts only an absent or empty response. Any present response is fully verified.
3. Verify order: size cap, then MAC/signature over the exact bytes (constant time), then strict schema parse, then expiry, hostname, action, work, then `store.claim`. Nothing parsed before the MAC check.
4. Secrets: required at startup, at least 32 bytes from a CSPRNG, never logged, never in a response, never in the browser. Refuse values that appear in docs or examples.
5. Store keys are derived from MACed data, never raw client input. Warn when `memoryStore` runs with `NODE_ENV=production`.
6. `trustProxy: false` by default; when true, use the right-most `X-Forwarded-For` hop added by the adopter's proxy.
7. Challenge endpoint: `GET` only, `cache-control: no-store`, JSON, no CORS headers, `Sec-Fetch-Site` must be `same-origin` or `none` when present.
8. Errors are stable codes; no stack traces, secrets or internal values in responses or logs. Tokens and challenges are not logged.
9. Sidecar `/verify` listens on 127.0.0.1 by default; `QGATE_VERIFY_SECRET` compared with `timingSafeEqual`.
10. CLI `keygen --out`: open with `wx` and mode `0o600`.

## Browser files (`qgate.js`, `qgate-worker.js`)

11. Run under `script-src 'self'` and `worker-src 'self'` with no `unsafe-inline`, `unsafe-eval` or `blob:`. No `eval`, `new Function`, string timers, `innerHTML`, `insertAdjacentHTML`, `document.write`.
12. `data-endpoint` resolved with `new URL()`; refused unless same origin. `data-qgate-action` validated against `^[A-Za-z0-9_/-]{1,64}$`.
13. Only global: `window.qgate`. Never touches `window.grecaptcha`, its callbacks, `g-recaptcha-response`, or form submission.
14. No cookies, storage, third-party requests or console output of tokens. Deterministic build, no source maps in releases.

## Website (`apps/site`)

15. Static export only: no server code, middleware, API routes, cookies, analytics, or forms that submit.
16. Zero third-party requests: fonts, images, scripts and styles are self-hosted. The only external links are plain `<a>` to github.com with `rel="noopener noreferrer"` when `target="_blank"`.
17. No inline event handlers or `javascript:` URLs; inline scripts only as emitted by Next.js (hashed by `csp.mjs`).
18. Every build runs `node scripts/csp.mjs out` (Pages workflow and CI); a failure blocks deploy.
19. Nothing secret in the bundle: no `NEXT_PUBLIC_*` values except the base path and site origin. The demo generates its secret in the page.
20. Copy is honest: "works alongside reCAPTCHA", PoW described as a cost layer, no "unbreakable".

## Repository and pipeline

21. Every GitHub Action pinned by full commit SHA with a version comment. Default `permissions: {}` or `contents: read`; write scopes only on the job that needs them. No `pull_request_target`, no `workflow_run` with untrusted checkout.
22. `persist-credentials: false` on every checkout. No dependency cache on deploy or release jobs.
23. Releases only from `vX.Y.Z` tags through `release.yml` in the protected `release` environment: npm trusted publishing with provenance, SRI values, build provenance attestation.
24. Exact dependency pins (`save-exact`), `min-release-age=7`, Dependabot cooldown 7 days, `npm ci --ignore-scripts`.
25. CI must pass: typecheck, lint, format, tests, static build + CSP check, E2E, `npm audit --omit=dev` (high), `npm audit signatures`, gitleaks (full history), Semgrep, CodeQL (once public).
26. No secrets, `.env` files with values, private keys or personal data in the repo. Internal business documents stay out of the public tree.
