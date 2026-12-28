// Pass tokens signed with ML-DSA-65 (FIPS 204).
//
// Format:  qg1.<header>.<payload>.<signature>   (all base64url)
// The signature covers the ASCII string "qg1.<header>.<payload>" and uses the
// FIPS 204 context string "qgate-pass-v1" for domain separation.
// The header carries `alg` and `kid` for crypto agility and key rotation.

import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { randomBytes } from "@noble/hashes/utils.js";
import { b64url, b64urlJson, fromB64url, isInt, isStr, parseB64urlJson, utf8 } from "./encoding.ts";
import { ACTION_RE } from "./challenge.ts";

export const TOKEN_PREFIX = "qg1";
export const TOKEN_ALG = "ML-DSA-65";
const CONTEXT = utf8("qgate-pass-v1");

export interface TokenHeader {
  alg: typeof TOKEN_ALG;
  kid: string;
}

export interface PassPayload {
  /** Token id, single use. */
  jti: string;
  /** Site key. */
  sk: string;
  /** Hostname where the challenge was solved. */
  hn: string;
  /** Optional action name set by the integrator (e.g. "login"). */
  act?: string;
  /** Risk score in [0, 1]; 1.0 = very likely human. */
  sc: number;
  iat: number;
  exp: number;
}

export interface SigningKey {
  kid: string;
  secretKey: Uint8Array;
  publicKey: Uint8Array;
}

export function generateSigningKey(kid: string, seed?: Uint8Array): SigningKey {
  const { secretKey, publicKey } = ml_dsa65.keygen(seed);
  return { kid, secretKey, publicKey };
}

export interface IssuePassInput {
  key: SigningKey;
  siteKey: string;
  hostname: string;
  score: number;
  action?: string;
  ttlSeconds?: number;
  now?: number;
}

export function issuePassToken(input: IssuePassInput): string {
  if (!(input.score >= 0 && input.score <= 1)) throw new Error("score must be in [0, 1]");
  if (input.action !== undefined && input.action !== "" && !ACTION_RE.test(input.action))
    throw new Error("invalid action");
  const iat = input.now ?? Math.floor(Date.now() / 1000);
  const header: TokenHeader = { alg: TOKEN_ALG, kid: input.key.kid };
  const payload: PassPayload = {
    jti: b64url(randomBytes(16)),
    sk: input.siteKey,
    hn: input.hostname,
    ...(input.action ? { act: input.action } : {}),
    sc: Math.round(input.score * 100) / 100,
    iat,
    exp: iat + (input.ttlSeconds ?? 120),
  };
  const signingInput = `${TOKEN_PREFIX}.${b64urlJson(header)}.${b64urlJson(payload)}`;
  const sig = ml_dsa65.sign(utf8(signingInput), input.key.secretKey, { context: CONTEXT });
  return `${signingInput}.${b64url(sig)}`;
}

export type TokenError =
  | "malformed"
  | "unsupported-alg"
  | "unknown-key"
  | "bad-signature"
  | "expired"
  | "not-yet-valid"
  | "wrong-site"
  | "wrong-hostname";

export interface VerifyPassInput {
  token: string;
  /** Public keys by kid. Several are accepted during key rotation. */
  publicKeys: Record<string, Uint8Array>;
  expectedSiteKey?: string;
  /** When given, the token's hostname must be one of these (exact, lower-case). */
  expectedHostnames?: readonly string[];
  now?: number;
  /** Allowed clock skew in seconds. */
  leeway?: number;
}

export type VerifyPassResult =
  { ok: true; header: TokenHeader; payload: PassPayload } | { ok: false; error: TokenError };

/**
 * Verifies signature and claims. Does NOT enforce single use: callers must
 * record `payload.jti` (e.g. in Redis with TTL = exp - now) and reject repeats.
 * qgate's verifyToken() does this with the configured store.
 */
export function verifyPassToken(input: VerifyPassInput): VerifyPassResult {
  if (input.token.length > 8192) return { ok: false, error: "malformed" };
  const [prefix, headerB64, payloadB64, sigB64, ...rest] = input.token.split(".");
  if (
    prefix !== TOKEN_PREFIX ||
    headerB64 === undefined ||
    payloadB64 === undefined ||
    sigB64 === undefined ||
    rest.length > 0
  ) {
    return { ok: false, error: "malformed" };
  }

  let header: TokenHeader;
  let payload: PassPayload;
  let sig: Uint8Array;
  try {
    header = parseB64urlJson<TokenHeader>(headerB64);
    payload = parseB64urlJson<PassPayload>(payloadB64);
    sig = fromB64url(sigB64);
  } catch {
    return { ok: false, error: "malformed" };
  }
  if (typeof header !== "object" || header === null || typeof payload !== "object" || payload === null) {
    return { ok: false, error: "malformed" };
  }
  if (header.alg !== TOKEN_ALG || typeof header.kid !== "string") return { ok: false, error: "unsupported-alg" };
  const pk = Object.hasOwn(input.publicKeys, header.kid) ? input.publicKeys[header.kid] : undefined;
  if (!pk) return { ok: false, error: "unknown-key" };

  const signingInput = utf8(`${prefix}.${headerB64}.${payloadB64}`);
  let valid: boolean;
  try {
    valid = ml_dsa65.verify(sig, signingInput, pk, { context: CONTEXT });
  } catch {
    valid = false;
  }
  if (!valid) return { ok: false, error: "bad-signature" };

  if (!isPassPayload(payload)) return { ok: false, error: "malformed" };
  const now = input.now ?? Math.floor(Date.now() / 1000);
  const leeway = input.leeway ?? 5;
  if (now - leeway >= payload.exp) return { ok: false, error: "expired" };
  if (payload.iat > now + leeway) return { ok: false, error: "not-yet-valid" };
  if (input.expectedSiteKey !== undefined && payload.sk !== input.expectedSiteKey) {
    return { ok: false, error: "wrong-site" };
  }
  if (input.expectedHostnames !== undefined && !input.expectedHostnames.includes(payload.hn)) {
    return { ok: false, error: "wrong-hostname" };
  }
  return { ok: true, header, payload };
}

function isPassPayload(p: unknown): p is PassPayload {
  if (typeof p !== "object" || p === null || Array.isArray(p)) return false;
  const o = p as Record<string, unknown>;
  return (
    isStr(o.jti, 64) &&
    o.jti.length > 0 &&
    isStr(o.sk, 256) &&
    isStr(o.hn, 253) &&
    (o.act === undefined || (typeof o.act === "string" && ACTION_RE.test(o.act))) &&
    typeof o.sc === "number" &&
    o.sc >= 0 &&
    o.sc <= 1 &&
    isInt(o.iat) &&
    isInt(o.exp)
  );
}
