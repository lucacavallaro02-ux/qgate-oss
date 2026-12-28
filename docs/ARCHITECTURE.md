# Architecture (v2, self-hosted)

qGATE v2 is a library, not a service. Everything runs on the adopter's own site, next to the
reCAPTCHA it already uses. There is no qGATE server, no account, no API key to request and no
telemetry. The project's only hosted piece is the static documentation site on GitHub Pages.

## Components

| Component | Path | Role |
|---|---|---|
| Protocol | `packages/protocol` | Pure functions, no I/O: HMAC-SHA-256 challenges (`qgc1.`), PoW check, ML-DSA-65 pass tokens (`qg1.`), portable base64url. Bundled into the npm package. |
| Server package | `packages/server` (npm `qgate`) | `createQgate()`: challenge handler, `verify()`, `verifyWithRecaptcha()`, stores, scoring, optional token mode. CLI `qgate keygen` / `qgate serve` (sidecar for PHP, Python, Ruby...). |
| Browser script | `packages/widget` → `packages/server/browser/qgate.js` + `qgate-worker.js` | Served by the adopter from their own origin. Solves the PoW in a Web Worker and writes a hidden `qgate-response` field. No UI; never touches reCAPTCHA. |
| Examples | `examples/` | Express, Next.js, PHP and Flask with real reCAPTCHA v2 (Google's test keys); Playwright E2E on Express. |
| Site | `apps/site` | Static documentation site (Next.js export) on GitHub Pages. No backend, no forms that send data. |

## Flow (direct mode, the default)

```
Browser (adopter's page)                       Adopter's server (qgate package)
  reCAPTCHA widget, unchanged
  qgate.js: on first interaction with the form
    GET /qgate/challenge?action=login  ------>  challengeHandler: hostname allow-list, per-IP
                                                 rate + adaptive difficulty, HMAC-signed challenge
    <------  { challenge, difficulty, expiresAt }
    Worker finds nonce: SHA-256(challenge ":" nonce) has d leading zero bits
    hidden qgate-response = challenge.nonce.signals
  user submits the form (g-recaptcha-response + qgate-response)  ------>
                                                 verifyWithRecaptcha():
                                                   Google siteverify   (in parallel)
                                                   qGATE: MAC, expiry, hostname, action, work,
                                                          score, then claim (single use)
                                                 success only if BOTH pass
```

Token mode (optional): the browser posts the solution to `POST /qgate/answer` and receives an
ML-DSA-65 token; a different service can verify it with only the public key.

## State

The challenge itself is stateless (HMAC). State is needed only for single use and per-IP
counters, through a two-method `Store` interface (`claim`, `hit`):

- `memoryStore()` default, one process only (warns when `NODE_ENV=production`);
- `redisStore(client)` for ioredis or node-redis;
- `sqlStore({ query, dialect })` for Postgres or SQLite (`sqlStoreSchema()` gives the table).

Keys are stored as SHA-256 hashes of the challenge or token id, with TTL = remaining lifetime.
A response is claimed only after every other check passed, so garbage cannot fill the store.

## Keys

`npx qgate keygen` creates `QGATE_SECRET` (32 random bytes) locally, file mode 0600, refusing to
overwrite. `--tokens` adds ML-DSA-65 signing keys. Rotation: `QGATE_SECRET=new,old`. Weak or
published secrets are refused at startup. Nothing secret is ever sent to qGATE: there is no qGATE.

## Build and release

- Deterministic browser build (`packages/widget/build.mjs`), no sourcemaps; `--check` in CI fails
  if the committed files are stale. Sizes and SRI hashes are printed by the build.
- npm package: tsc to `dist`, protocol bundled, no install scripts, exact pins, `files` allow-list,
  provenance via trusted publishing (`release.yml`). See `docs/SECURITY_BASELINE.md`.
- `npm run check` (lint, types, tests, site build) gates every merge.
