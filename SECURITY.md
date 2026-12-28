# Security policy

qGATE is a free, open source project maintained by volunteers. It runs on your own server, next to the reCAPTCHA you already use. There is no qGATE service, so there is no qGATE server holding your data or your keys.

## Supported versions

| Version | Supported |
|---|---|
| 2.x (latest minor) | yes |
| 1.x (hosted prototype, never released) | no |

## Reporting a vulnerability

Please **do not open a public issue**. Report privately through GitHub: the repository's **Security** tab, then **Report a vulnerability**.

Include what you found, steps to reproduce, the version, and the impact you expect. We aim to acknowledge within 3 days and to ship a fix for critical issues within 14 days, then publish a GitHub security advisory (with a CVE when it applies). We credit reporters in the advisory unless you prefer otherwise. We have no bug bounty.

## Scope

In scope:
- the `qgate` npm package (library, CLI, sidecar) and the browser files `qgate.js` / `qgate-worker.js`;
- ways a qGATE failure, option or bug can make a site accept a request that its reCAPTCHA check rejected;
- the release pipeline (a way to publish a package or a website we did not build);
- the website in `apps/site`.

Out of scope:
- solving the proof of work faster with better hardware: qGATE is a cost layer, and its limits are documented in [`docs/THREAT_MODEL.md`](docs/THREAT_MODEL.md);
- reCAPTCHA itself (report to Google);
- misconfiguration that the docs warn against (`trustProxy: true` without a proxy, `memoryStore` on several instances, `failMode: "open"`), unless the docs are wrong;
- denial of service by volume, social engineering, missing headers that GitHub Pages cannot set.

Test only against your own installations.

## Verifying what you install

- npm releases are published from GitHub Actions with npm trusted publishing and carry **provenance**: `npm audit signatures` checks it.
- Each GitHub release lists the **sha384 SRI** values of `qgate.js` and `qgate-worker.js` and has a build provenance attestation: `gh attestation verify qgate.js --repo <owner>/<repo>`.
- We recommend serving the browser files from your own site.

## How we work

Rules for contributors are in [`docs/SECURITY_BASELINE.md`](docs/SECURITY_BASELINE.md). CI runs type checks, tests, a secret scan over the full history, static analysis, a dependency audit and signature check on every pull request. Dependencies are pinned exactly and kept to the `@noble` cryptography libraries at runtime.
