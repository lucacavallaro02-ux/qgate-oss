/// <reference lib="webworker" />
// Landing-page demo: a real SHA-256 proof-of-work followed by a real ML-DSA-65 sign + verify,
// off the main thread. Same algorithms as @qgate/protocol; keys are throwaway and never leave the tab.
import { sha256 } from "@noble/hashes/sha2.js";

type Msg = { type: "run"; difficulty: number };
export type DemoEvent =
  | { type: "progress"; hashes: number }
  | { type: "solved"; hashes: number; ms: number; nonce: number }
  | {
      type: "signed";
      signMs: number;
      verifyMs: number;
      sigBytes: number;
      tokenBytes: number;
      valid: boolean;
      token: string;
    }
  | { type: "error" };

const enc = new TextEncoder();

function leadingZeroBits(h: Uint8Array): number {
  let n = 0;
  for (const byte of h) {
    if (byte === 0) {
      n += 8;
      continue;
    }
    return n + Math.clz32(byte) - 24;
  }
  return n;
}

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

self.onmessage = async (e: MessageEvent<Msg>) => {
  if (e.data?.type !== "run") return;
  try {
    const d = Math.min(20, Math.max(8, e.data.difficulty | 0));
    const rnd = new Uint8Array(16);
    crypto.getRandomValues(rnd);
    const challenge = `qgc1.${b64url(rnd)}`;
    const t0 = performance.now();
    let nonce = 0;
    for (;;) {
      const h = sha256(enc.encode(`${challenge}:${nonce}`));
      if (leadingZeroBits(h) >= d) break;
      nonce++;
      if ((nonce & 4095) === 0) postMessage({ type: "progress", hashes: nonce } satisfies DemoEvent);
    }
    const solveMs = performance.now() - t0;
    postMessage({ type: "solved", hashes: nonce + 1, ms: Math.round(solveMs), nonce } satisfies DemoEvent);

    const { ml_dsa65 } = await import("@noble/post-quantum/ml-dsa.js");
    const seed = new Uint8Array(32);
    crypto.getRandomValues(seed);
    const { secretKey, publicKey } = ml_dsa65.keygen(seed);
    const now = Math.floor(Date.now() / 1000);
    const header = b64url(enc.encode(JSON.stringify({ alg: "ML-DSA-65", kid: "demo" })));
    const payload = b64url(
      enc.encode(
        JSON.stringify({
          v: 1,
          sk: "qgpk_demo",
          hn: location.hostname,
          act: "demo",
          sc: 0.9,
          iat: now,
          exp: now + 120,
          n: nonce,
        }),
      ),
    );
    const input = enc.encode(`qg1.${header}.${payload}`);
    const s0 = performance.now();
    const sig = ml_dsa65.sign(input, secretKey, { context: enc.encode("qgate-pass-v1") });
    const signMs = performance.now() - s0;
    const v0 = performance.now();
    const valid = ml_dsa65.verify(sig, input, publicKey, { context: enc.encode("qgate-pass-v1") });
    const verifyMs = performance.now() - v0;
    const token = `qg1.${header}.${payload}.${b64url(sig)}`;
    postMessage({
      type: "signed",
      signMs: Math.round(signMs * 10) / 10,
      verifyMs: Math.round(verifyMs * 10) / 10,
      sigBytes: sig.length,
      tokenBytes: token.length,
      valid,
      token,
    } satisfies DemoEvent);
  } catch {
    postMessage({ type: "error" } satisfies DemoEvent);
  }
};
