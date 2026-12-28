/// <reference lib="webworker" />
// Proof-of-work only (used by the preview checkbox on our own forms).
import { sha256 } from "@noble/hashes/sha2.js";

const enc = new TextEncoder();
self.onmessage = (e: MessageEvent<{ type: "run"; difficulty: number }>) => {
  const d = Math.min(20, Math.max(8, e.data.difficulty | 0));
  const rnd = new Uint8Array(16);
  crypto.getRandomValues(rnd);
  const challenge = Array.from(rnd, (b) => b.toString(16).padStart(2, "0")).join("");
  const t0 = performance.now();
  for (let nonce = 0; ; nonce++) {
    const h = sha256(enc.encode(`${challenge}:${nonce}`));
    let bits = 0;
    for (const byte of h) {
      if (byte === 0) {
        bits += 8;
        continue;
      }
      bits += Math.clz32(byte) - 24;
      break;
    }
    if (bits >= d) {
      postMessage({ type: "solved", hashes: nonce + 1, ms: Math.round(performance.now() - t0), nonce });
      return;
    }
  }
};
