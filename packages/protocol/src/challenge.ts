// Stateless proof-of-work challenges.
//
// The server issues a challenge authenticated with HMAC-SHA-256. Symmetric
// primitives with 256-bit keys keep >=128-bit security against Grover, so the
// challenge layer is already quantum-safe without public-key cryptography.
// The client must find a nonce such that SHA-256(challenge || ":" || nonce)
// starts with `difficulty` zero bits.

import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { randomBytes } from "@noble/hashes/utils.js";
import { b64url, b64urlJson, equalBytes, fromB64url, isInt, isStr, parseB64urlJson, utf8 } from "./encoding.ts";

export const CHALLENGE_PREFIX = "qgc1";
export const MAX_DIFFICULTY = 32;

export interface ChallengePayload {
  /** Challenge id, random 128-bit, base64url. Used for replay protection. */
  cid: string;
  /** Public site key the challenge was issued for. */
  sk: string;
  /** Hostname the widget runs on (checked against the site's allow-list). */
  hn: string;
  /** Required leading zero bits. */
  d: number;
  /** Issued at / expires at, unix seconds. */
  iat: number;
  exp: number;
  /** Issued at, unix milliseconds (server-side solve-time measurement without server state). */
  ims?: number;
  /** Action the challenge was requested for (optional; bound into the pass token). */
  act?: string;
}

export const ACTION_RE = /^[A-Za-z0-9_/-]{1,64}$/;

export interface IssueChallengeInput {
  hmacKey: Uint8Array;
  siteKey: string;
  hostname: string;
  difficulty: number;
  ttlSeconds?: number;
  now?: number;
  /** Unix milliseconds; defaults to `now * 1000` when `now` is given, else Date.now(). */
  nowMs?: number;
  action?: string;
}

export function issueChallenge(input: IssueChallengeInput): { challenge: string; payload: ChallengePayload } {
  const { hmacKey, siteKey, hostname, difficulty } = input;
  if (hmacKey.length < 32) throw new Error("hmacKey must be at least 32 bytes");
  if (!Number.isInteger(difficulty) || difficulty < 0 || difficulty > MAX_DIFFICULTY) {
    throw new Error(`difficulty must be an integer in [0, ${MAX_DIFFICULTY}]`);
  }
  if (input.action !== undefined && !ACTION_RE.test(input.action)) throw new Error("invalid action");
  const ims = input.nowMs ?? (input.now !== undefined ? input.now * 1000 : Date.now());
  const iat = input.now ?? Math.floor(ims / 1000);
  const payload: ChallengePayload = {
    cid: b64url(randomBytes(16)),
    sk: siteKey,
    hn: hostname,
    d: difficulty,
    iat,
    exp: iat + (input.ttlSeconds ?? 120),
    ims,
    ...(input.action !== undefined ? { act: input.action } : {}),
  };
  const body = `${CHALLENGE_PREFIX}.${b64urlJson(payload)}`;
  const tag = hmac(sha256, hmacKey, utf8(body));
  return { challenge: `${body}.${b64url(tag)}`, payload };
}

export type ChallengeError =
  "malformed" | "bad-signature" | "expired" | "wrong-site" | "wrong-hostname" | "insufficient-work";

export interface VerifySolutionInput {
  hmacKey: Uint8Array;
  challenge: string;
  nonce: string;
  expectedSiteKey: string;
  /** Exact hostname, or a predicate (e.g. an allow-list) checked after the MAC. */
  expectedHostname: string | ((hostname: string) => boolean);
  now?: number;
}

export type VerifySolutionResult = { ok: true; payload: ChallengePayload } | { ok: false; error: ChallengeError };

export function verifySolution(input: VerifySolutionInput): VerifySolutionResult {
  if (input.challenge.length > 4096) return { ok: false, error: "malformed" };
  const [prefix, body, tagB64, ...rest] = input.challenge.split(".");
  if (prefix !== CHALLENGE_PREFIX || body === undefined || tagB64 === undefined || rest.length > 0) {
    return { ok: false, error: "malformed" };
  }
  if (!/^[0-9]{1,16}$/.test(input.nonce)) return { ok: false, error: "malformed" };

  // Authenticate first, parse after: attacker-controlled JSON is never parsed before the MAC check.
  let tag: Uint8Array;
  try {
    tag = fromB64url(tagB64);
  } catch {
    return { ok: false, error: "malformed" };
  }
  const expected = hmac(sha256, input.hmacKey, utf8(`${prefix}.${body}`));
  if (!equalBytes(tag, expected)) return { ok: false, error: "bad-signature" };
  let payload: ChallengePayload;
  try {
    payload = parseB64urlJson<ChallengePayload>(body);
  } catch {
    return { ok: false, error: "malformed" };
  }
  if (!isChallengePayload(payload)) return { ok: false, error: "malformed" };

  const now = input.now ?? Math.floor(Date.now() / 1000);
  if (now >= payload.exp) return { ok: false, error: "expired" };
  if (payload.sk !== input.expectedSiteKey) return { ok: false, error: "wrong-site" };
  const hostOk =
    typeof input.expectedHostname === "function"
      ? input.expectedHostname(payload.hn)
      : payload.hn === input.expectedHostname;
  if (!hostOk) return { ok: false, error: "wrong-hostname" };
  if (leadingZeroBits(powHash(input.challenge, input.nonce)) < payload.d) {
    return { ok: false, error: "insufficient-work" };
  }
  return { ok: true, payload };
}

function isChallengePayload(p: unknown): p is ChallengePayload {
  if (typeof p !== "object" || p === null || Array.isArray(p)) return false;
  const o = p as Record<string, unknown>;
  return (
    isStr(o.cid, 64) &&
    isStr(o.sk, 256) &&
    isStr(o.hn, 253) &&
    isInt(o.d) &&
    o.d >= 0 &&
    o.d <= MAX_DIFFICULTY &&
    isInt(o.iat) &&
    isInt(o.exp) &&
    (o.ims === undefined || isInt(o.ims)) &&
    (o.act === undefined || (typeof o.act === "string" && ACTION_RE.test(o.act)))
  );
}

/** Reads a challenge's payload WITHOUT authenticating it (e.g. the solver reading `d`). Never trust the result. */
export function peekChallenge(challenge: string): ChallengePayload | null {
  const body = challenge.length <= 4096 ? challenge.split(".")[1] : undefined;
  if (body === undefined) return null;
  try {
    const p = parseB64urlJson<unknown>(body);
    return isChallengePayload(p) ? p : null;
  } catch {
    return null;
  }
}

export function powHash(challenge: string, nonce: string): Uint8Array {
  return sha256(utf8(`${challenge}:${nonce}`));
}

export function leadingZeroBits(bytes: Uint8Array): number {
  let bits = 0;
  for (const byte of bytes) {
    if (byte === 0) {
      bits += 8;
      continue;
    }
    return bits + Math.clz32(byte) - 24;
  }
  return bits;
}

/** Reference solver. The browser widget uses the same algorithm via WebCrypto in a Web Worker. */
export function solveChallenge(challenge: string, maxIterations = 50_000_000): string {
  const payload = peekChallenge(challenge);
  if (!payload) throw new Error("malformed challenge");
  for (let n = 0; n < maxIterations; n++) {
    const nonce = String(n);
    if (leadingZeroBits(powHash(challenge, nonce)) >= payload.d) return nonce;
  }
  throw new Error("no solution found within maxIterations");
}
