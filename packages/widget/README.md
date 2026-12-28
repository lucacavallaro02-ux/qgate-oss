# @qgate/widget (source of the browser script)

Source of `qgate.js` and `qgate-worker.js`. Not published on its own: `node build.mjs` writes the
built files to `packages/server/browser/`, which ship in the `qgate` npm package and are served by
the adopter from their own origin. Usage: [`packages/server/README.md`](../server/README.md).

- `src/core.js`: SHA-256 with a midstate (challenge prefix hashed once), `Int32Array` rounds.
- `src/worker.src.js`: solves in a Web Worker; `src/qgate.src.js`: attaches to forms that contain
  `.g-recaptcha` or carry `data-qgate`, writes the hidden `qgate-response` field.
- Never touches reCAPTCHA, never prevents or re-sends a submit. No UI, cookies, storage,
  third-party requests, dynamic code or HTML strings. Works under `script-src 'self'; worker-src 'self'`.
- Deterministic build, no sourcemaps. `node build.mjs --check` fails if the committed output is
  stale. About 6.6 KB + 2.9 KB gzip.
- Tests: `npm test` (midstate matches the protocol solver; jsdom attach / verify / no-eval checks).
