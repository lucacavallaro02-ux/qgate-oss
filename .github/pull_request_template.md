## What and why

## Checklist (docs/SECURITY_BASELINE.md)

- [ ] Inputs validated on the server, with size limits; MAC or signature checked before parsing
- [ ] The browser script still never touches `window.grecaptcha` or a form's submit
- [ ] No secrets in code, logs, URLs, examples or the website bundle
- [ ] The website makes no third-party requests (CSP check passes)
- [ ] New dependencies justified and pinned
- [ ] Tests added or updated
