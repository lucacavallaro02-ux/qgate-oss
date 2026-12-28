# Memory-hard work: prototype and result

**Status: experiment, off by default, not recommended.** It narrows the discount a GPU gets, but the
cost it adds for a farm stays thousands of times below what the farm already pays to get past reCAPTCHA.

## What the prototype does

`createQgate({ memory: { logN: 14, bits: 4 } })` asks the browser for extra work on top of `difficulty`:

1. find the first `w` such that `scrypt(challenge ":" w, "qgm1", N = 2^logN, r = 8, p = 1)` starts with
   `bits` zero bits (2^logN KiB of memory and 2^bits evaluations on average);
2. find `n` such that `SHA-256(challenge ":" w ":" n)` starts with `difficulty` zero bits.

The server checks, in order: MAC, expiry, hostname, step 2 (cheap), then claims the challenge, then runs
one scrypt evaluation in Node's thread pool. A forged response without step 2 never reaches scrypt, and one
challenge buys at most one evaluation. Per-IP load raises `bits` (at most +4) instead of `difficulty`.

Why scrypt and not Argon2id: scrypt's inner loop uses only 32-bit operations, so plain JavaScript runs at
about 65% of native speed. Argon2id needs 64-bit multiplications (JavaScript was 5-6x slower than native in a
quick test), so it would need WebAssembly and `'wasm-unsafe-eval'` in the adopter's CSP. Node verifies scrypt
natively, with no new dependency. The browser files grow from 6.6 to 9.0 KB and from 2.9 to 5.2 KB (gzip).

## Measurements

2026-12-28, 4-core Intel Xeon 2.3 GHz VM, Chromium 159, Node 22.24, 60 solves per row, real challenges
solved in the worker by the shipped files. Reproduce with `node packages/server/bench/memory.mjs 60`.

| Work | Solve mean | median | p95 | Server verify (median) |
|---|---|---|---|---|
| today, SHA-256, 18 bits | 115 ms | 72 ms | 384 ms | 0.24 ms |
| scrypt 8 MiB, 3 bits | 195 ms | 163 ms | 496 ms | 15 ms |
| scrypt 16 MiB, 3 bits | 390 ms | 271 ms | 1.3 s | 31 ms |
| scrypt 16 MiB, 4 bits | 661 ms | 488 ms | 2.3 s | 31 ms |
| scrypt 32 MiB, 3 bits | 798 ms | 606 ms | 2.0 s | 70 ms |

(The 0.24 ms includes JIT warm-up over 60 calls; a warmed-up server takes about 0.04 ms.)

One 16 MiB evaluation on the main thread takes 45 ms, 211 ms with DevTools' 4x CPU slowdown and 308 ms with
6x. At 4 bits (16 evaluations) that is about 3.4 s and 4.9 s on average, three times more at p95. DevTools
does not model a phone's memory, so **real phones are still unmeasured**.

One server core verifies about 32 responses per second at 16 MiB.

## What a farm pays

Compute per 1,000 passes, for an attacker who writes a native solver:

| Work | RTX 4090 | Cloud CPU, shared to dedicated |
|---|---|---|
| today, 18 bits | $0.000001 | not measured |
| scrypt 8 MiB, 3 bits | $0.00005 | $0.0001 - $0.001 |
| scrypt 16 MiB, 4 bits | $0.0002 | $0.0005 - $0.004 |
| scrypt 16 MiB, 8 bits (heaviest per-IP load) | $0.003 | $0.008 - $0.07 |

Inputs:

- GPU speed: published hashcat run, 22.0 GH/s for SHA-256 and 7,126/s for scrypt N = 16384, r = 8, p = 1
  ([benchmark](https://gist.github.com/Chick3nman/32e662a5bb63bc4f51b847bb422222fd)). For 8 and 32 MiB we
  assume speed inversely proportional to memory. A qGATE hash is somewhat more than one hashcat SHA-256.
- GPU price: $0.33/h, typical on 2026-12-28 ([source](https://aliteq.com/cheapest-rtx-4090-rental-2026)).
- CPU: 32 evaluations/s per core measured here; EUR 0.003 (CX53) to 0.028 (CCX23) per vCPU-hour
  ([source](https://costgoat.com/pricing/hetzner)), converted at an assumed 1.17 USD/EUR. We assume those vCPUs are as fast as ours.

For comparison, solving services list about $0.50 to $3 per 1,000 reCAPTCHAs
([list prices, November 2025, published by a vendor](https://ucaptcha.net/blog/cheapest-captcha-services/)).

## Conclusion

- **The relative gain is real.** 16 MiB at 4 bits costs a GPU about 190 times more than today. Part of that is
  simply asking visitors for more time: at the same waiting time the gain over SHA-256 is about 30 times.
- **The absolute gain is not useful.** $0.0002 against at least $0.50 for reCAPTCHA is about 0.04% more.
- **Bigger parameters do not fix it.** Adding $0.50 per 1,000 for a GPU farm would take about 29 minutes of
  computation from every visitor. The limit is structural: memory-hard work can at best make a farm pay for
  the same machine time as a visitor, and a second of machine time costs next to nothing.
- **The price is paid by honest parties.** Slow phones wait seconds, and the server goes from 0.04 ms to about 30 ms
  per verification. One IP at the hard limit (1,200 challenges per minute) could keep over half a core busy.

## Before anyone enables it

Phone measurements, a cap on queued scrypt evaluations, a lower per-IP limit in memory mode, an adjusted
native-solver score (it only looks at the hash gate), and support in the site's own demo.
