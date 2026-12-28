/// <reference lib="webworker" />
// Fallback benchmark when qgate.js isn't published on this site: SHA-256 hashes for `ms` milliseconds.
import { sha256 } from "@noble/hashes/sha2.js";

export type BenchEvent = { type: "result"; hashes: number; ms: number };

self.onmessage = (e: MessageEvent<{ ms: number }>) => {
  const enc = new TextEncoder();
  const prefix = "qgate-benchmark:";
  const start = performance.now();
  let n = 0;
  while (performance.now() - start < e.data.ms) {
    for (let i = 0; i < 2000; i++) sha256(enc.encode(prefix + n++));
  }
  const msg: BenchEvent = { type: "result", hashes: n, ms: performance.now() - start };
  (self as unknown as Worker).postMessage(msg);
};
