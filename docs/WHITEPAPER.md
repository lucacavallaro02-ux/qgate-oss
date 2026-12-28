# qGATE: a proof-of-work layer next to reCAPTCHA

**Whitepaper, version 0.2 (draft, v2.0 beta), December 2026**

## Abstract

qGATE is a free, open source (Apache-2.0) add-on that runs **next to** the reCAPTCHA a website
already uses. It does not replace reCAPTCHA. A small browser script solves an adaptive SHA-256
proof of work in a Web Worker; the site's own server verifies the solution together with Google's
siteverify and accepts the form only if both pass. Everything runs on the adopter's
infrastructure with keys generated locally: no account, no hosted service, no telemetry. An
optional token mode signs the result with **ML-DSA-65** (NIST FIPS 204) so that a separate
service can verify it with only a public key.

This paper describes the protocol, the cryptographic choices and, as importantly, its limits.

## 1. Problem

Bot traffic (credential stuffing, fake sign-ups, card testing, comment spam) is a cost every
public form pays. reCAPTCHA is widely deployed and useful, but it is a single opaque signal, and
visual puzzles are increasingly solved by multimodal models while punishing people who use
assistive technology. A second, independent and transparent layer that makes each automated
submission cost real CPU time raises the price of abuse without adding friction for people.

## 2. Honest design goals

No CAPTCHA, and no proof of work, can guarantee that an automated agent never passes: an agent
driving a real browser on a real device produces the same signals a person does, and a GPU or
native solver computes SHA-256 far faster than JavaScript. qGATE therefore does **not** claim to be
unbreakable, or to stop AI models. It is a **cost layer**, not proof of humanity. Its goals:

| Goal | How it is measured |
|---|---|
| G1. Make each automated submission cost CPU time, rising with request rate. | Hashes per pass at each difficulty; adaptive steps per IP. |
| G2. Be invisible to people: no UI, solved before the user finishes typing. | Solve times per device class (docs/BENCHMARKS.md, "test your device" page). |
| G3. Never accept a forged, tampered, expired or replayed response. | Tests, E2E, independent review before 1.0. |
| G4. Never weaken the existing reCAPTCHA. | The rule is "both must pass"; the script never touches reCAPTCHA (static check in CI). |
| G5. Collect nothing. | No cookies, no storage, no third-party requests; data stays on the adopter's server. |

## 3. Protocol

### 3.1 Challenge

`GET /qgate/challenge?action=<a>` on the adopter's server returns a stateless challenge
`qgc1.<payload>.<tag>`. The payload holds a random 128-bit id, the hostname (from the request's
`Origin` / `Host`, checked against an allow-list), the action, the difficulty `d`, issue time in
ms and an expiry (default 120 s); `tag = HMAC-SHA-256(QGATE_SECRET, "qgc1." || payload)`.

Difficulty starts at 18 bits and rises by 2 bits per step for an IP (IPv6 per /64) issuing more
than 30, 120 and 600 challenges a minute; above 1200 a minute it answers 429. Each step multiplies
an attacker's cost by four while a normal visitor never sees it.

### 3.2 Solution

The script finds a nonce such that `SHA-256(challenge || ":" || nonce)` has at least `d` leading
zero bits. It uses a SHA-256 midstate (the challenge prefix is hashed once), which makes the
JavaScript solver about 10x faster than a naive one. It starts solving at the first interaction
with the form, so the work is usually done before the user submits. The value written into the
hidden field is `challenge.nonce.signals`, where the signals are three booleans (webdriver,
headless, any interaction).

### 3.3 Verification and score

The server checks, in this order: MAC (before parsing anything), strict payload shape, expiry
(with ±5 s skew), hostname, action, the work itself. Only then does it **claim** the challenge id
in its store (single use, TTL = remaining lifetime), so invalid input cannot fill the store.

The score in `[0.1, 0.9]` uses values the server measures, not ones the client reports: the
**implied hash rate** `(nonce + 1) / elapsed` (nonces are sequential, so this is a lower bound)
above `maxHashRate` (20 MH/s) costs 0.5; a submission faster than `minHumanMs` (1 s) costs 0.3.
Client signals can only lower the score (webdriver -0.8, headless -0.7, no interaction -0.1);
malformed signals give the minimum. The answer has reCAPTCHA's shape: `success`, `score`,
`action`, `hostname`, `challenge_ts`, `error-codes`.

`verifyWithRecaptcha()` calls Google and checks qGATE in parallel and succeeds only if reCAPTCHA
succeeds **and** the qGATE score reaches `minQgateScore` (0.5). Google unreachable is a failure.
With the default `failMode: "closed"` a missing qGATE response is a failure; `failMode: "open"`
lets reCAPTCHA alone decide when (and only when) the qGATE field is missing.

### 3.4 Pass tokens (optional)

In token mode the server answers `POST /qgate/answer` with

```
qg1.<header>.<payload>.<signature>
header  = {"alg":"ML-DSA-65","kid":"..."}
payload = {"jti","sk","hn","act","sc","iat","exp"}        // exp = iat + 120 s
signature = ML-DSA-65.Sign(key_kid, "qg1.<header>.<payload>", ctx = "qgate-pass-v1")
```

`createTokenVerifier({ publicKeys })` verifies with only the public key and consumes the `jti` in
its own store. The FIPS 204 context string gives domain separation.

## 4. Cryptography

| Function | Algorithm | Standard | Quantum security |
|---|---|---|---|
| Challenge authentication | HMAC-SHA-256, 256-bit key | FIPS 198-1 | ≥128-bit (Grover) |
| Proof of work | SHA-256 | FIPS 180-4 | n/a (cost function) |
| Pass tokens (optional) | ML-DSA-65 | FIPS 204 | NIST category 3 |
| Store keys | SHA-256 of ids | FIPS 180-4 | n/a |

**Where post-quantum matters.** Challenges are symmetric, so quantum computers do not change
them. ML-DSA-65 matters only for token mode: with an elliptic-curve signature, a quantum attacker
could derive the signing key from the public key and mint tokens. qGATE is post-quantum ready
where public keys are used; it does not make reCAPTCHA or the site's TLS post-quantum.

**Implementation.** `@noble/hashes` 2.4.0 and `@noble/post-quantum` 0.7.1, pinned exactly. They
are widely used and test-vector-checked but **not independently audited**; an external review of
qGATE and its pinned libraries is a gate for 1.0.

## 5. Measurements

From docs/BENCHMARKS.md (Chromium on a server Xeon core): naive JS 0.31 MH/s, midstate JS
**3.0 MH/s**. At the default 18 bits (262,144 hashes on average) that is about 90 ms on a desktop
and an estimated 0.3 to 0.9 s on phones. **Phone times have not been measured yet**; the site's
"test your device" page collects them, and the defaults will be revisited with that data.

## 6. Threat model

Full detail in [THREAT_MODEL.md](THREAT_MODEL.md). In summary:

| Adversary | Defence | Residual risk |
|---|---|---|
| Script without a browser | Must solve PoW per submission; missing signals lower the score | Low to medium |
| Native / GPU solver | Implied-rate check only catches very fast submissions; cost per IP still rises | **Medium to high** |
| Headless browser farm | Adaptive difficulty per IP, environment signals, reCAPTCHA | Medium |
| AI agent in a real browser on a residential IP | Cost only; reCAPTCHA's own signals | **High: no CAPTCHA fully stops this** |
| Replay of a stolen response | Single use, 120 s lifetime, hostname and action binding | Low (with a shared store across instances) |
| Forged challenge | HMAC with a locally generated 256-bit key, weak keys refused | Low |
| Leaked `QGATE_SECRET` | Rotation with `new,old`; the key never leaves the adopter's server | Medium until rotated |

## 7. Privacy and accessibility

qGATE has no UI, sets no cookies, uses no storage and makes no third-party requests. The IP is
used only in memory or in the adopter's own store, as a rate-limit key with a one-minute TTL.
There is nothing for a person to fail: when the score is low the site decides what to do.

## 8. Roadmap

1. **Beta (now):** npm package, browser script, sidecar, examples, static site on GitHub Pages.
2. **Before 1.0:** phone measurements and default tuning; external security review of the code and
   pinned libraries; memory-hard PoW was prototyped with scrypt and is not recommended: see
   [MEMORY_HARD.md](MEMORY_HARD.md).
3. **Later:** native packages for other languages where the sidecar is not convenient.

## References

- NIST FIPS 180-4, 198-1, 204.
- NIST IR 8547 ipd, *Transition to Post-Quantum Cryptography Standards*.
- ACN, *Crittografia Quantum Safe* (Agenzia per la Cybersicurezza Nazionale).
- Google, *reCAPTCHA developer guide: verifying the user's response*.
