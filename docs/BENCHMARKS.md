# qGATE benchmarks and how the defaults were set

Measured 2026-12-28. Reproduce with `node packages/protocol/bench/bench.ts` (Node)
and `qgate.benchmark()` in a browser (the docs site has a "test your device" page).

| Solver | Machine | Hash rate |
|---|---|---|
| v1 widget (string SHA-256, full message per nonce) | Chromium, Intel Xeon server core | 0.31 MH/s |
| noble sha256 in Node (paper, 13 Dec) | same | 0.225 MH/s |
| v2 widget (midstate, Int32Array) | same | **3.0 MH/s** |
| Phones | not measured yet | expected 3-10x slower than desktop |

Expected hashes for difficulty d: 2^d (exponential distribution; p95 is about 3x the mean).

| d | hashes (mean) | desktop @ 3 MH/s | phone @ 0.3-1 MH/s |
|---|---|---|---|
| 16 | 65 536 | 22 ms | 65-220 ms |
| 18 (default) | 262 144 | 87 ms | 0.26-0.9 s |
| 20 | 1 048 576 | 0.35 s | 1-3.5 s |

Defaults: `difficulty: 18` (solving starts at the first interaction with the form, so it is done
long before submit); `maxHashRate: 20 MH/s`, well above any JS solver measured, far below native
SHA-NI (~100+ MH/s per core) and GPUs (GH/s). Re-check both once phone numbers are in.

Honest limit: in direct mode the elapsed time includes the user typing, so the implied-rate check
only catches very fast automated submissions; `minHumanMs` covers the obvious case. PoW is a cost
layer, not proof of humanity.
