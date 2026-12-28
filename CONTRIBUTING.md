# Contributing

Thanks for helping. qGATE is a small security component, so changes are reviewed carefully.

- Open an issue first for anything larger than a bug fix, so we can agree on the approach.
- One topic per pull request, with tests. `npm run check` must pass.
- Never disable or weaken a test or a security check to get CI green.
- Changes to the protocol or to cryptographic code need a note in `docs/WHITEPAPER.md` or
  `docs/THREAT_MODEL.md` explaining why.
- The browser script must never read, wrap or replace `window.grecaptcha`, and never intercept a
  form's submit. These are tested.
- Keep the website free of third-party requests; the CSP check in CI enforces it.
- Commit messages: imperative mood, short subject, body explaining why.
- By contributing you agree that your contribution is licensed under the Apache-2.0 license.

Security issues: do not open a public issue, see [SECURITY.md](SECURITY.md).
