# Changelog

## [2.0.0-beta.1] (unreleased)

qGATE 2.0 is a free, open source add-on that runs next to an existing reCAPTCHA.

### Added
- `qgate` package: challenge endpoint, `verify`, `verifyWithRecaptcha`, optional ML-DSA-65 token
  mode, memory/Redis/SQL stores, `keygen` CLI and a sidecar for non-Node backends.
- Browser script `qgate.js` with a dedicated worker and SHA-256 midstate solver.
- Static project website with 22 languages, integration guide and an in-browser demo.
- Examples for Express, Next.js, PHP and Python with reCAPTCHA.

### Changed
- License: Apache-2.0.
- Scoring uses the server-measured implied hash rate instead of client timings.
- Site headings use IBM Plex Sans (self-hosted) instead of Source Serif 4.

### Removed
- The hosted service of the 1.x pre-release: accounts, dashboard, site keys, plans and billing.
