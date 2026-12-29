// createQgate: challenge issuing and verification on the adopter's own server. No qGATE service.
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import {
  ACTION_RE,
  fromB64url,
  issueChallenge,
  issuePassToken,
  verifyPassToken,
  verifySolution,
  type ChallengePayload,
  type SigningKey,
  type VerifySolutionResult,
} from "@qgate/protocol";
import { parsePublicKeys, parseSecret, parseSigningKeys, QgateConfigError } from "./keys.ts";
import {
  clientIp,
  hostnameAllowed,
  ipBucket,
  HttpFailure,
  jsonResponse,
  normaliseHostname,
  parseJsonObject,
  readJsonBody,
  requestHostname,
} from "./http.ts";
import { createEscalation, type EscalationOptions, type Work } from "./escalation.ts";
import { createLimits, type LimitOptions } from "./limits.ts";
import { computeScore, MIN_SCORE } from "./score.ts";
import { memoryStore, type Store } from "./store.ts";
import { verifyRecaptcha, type RecaptchaResult } from "./recaptcha.ts";

/** Constant site key: v2 has no site keys, the secret itself identifies the deployment. */
const SITE = "qgate";
const DEFAULT_ACTION = "default";

export type ErrorCode =
  | "missing-input-response"
  | "invalid-input-response"
  | "bad-signature"
  | "timeout-or-duplicate"
  | "hostname-mismatch"
  | "action-mismatch"
  | "insufficient-work"
  | "rate-limited"
  | "low-score"
  | "limit-exceeded"
  | "recaptcha-failed"
  | "recaptcha-unreachable";

/** reCAPTCHA-shaped on purpose, so it slots next to the code that already reads Google's answer. */
export interface VerifyResult {
  success: boolean;
  score: number;
  action: string;
  hostname: string;
  challenge_ts: string;
  "error-codes": ErrorCode[];
}

export interface QgateOptions {
  /** >= 32 random bytes, base64url (npx qgate keygen). While rotating: "new,old" or `secrets`. */
  secret?: string;
  /** [new, old, ...]: challenges are issued with the first, verified with any. */
  secrets?: string[];
  /** Allowed hostnames ("example.com", "*.example.com"), checked against Origin, then Host. */
  hostnames: string[];
  /** Default memoryStore(): single process only. Use redisStore/sqlStore with more than one instance. */
  store?: Store;
  /** Base difficulty in leading zero bits, 12..22. Default 18 (docs/BENCHMARKS.md). Rises per IP under load. */
  difficulty?: number;
  /**
   * Off by default: work that keeps doubling for the same address or network over an hour, then a refusal,
   * instead of the per-minute limits. `{}` for the defaults. See docs/ESCALATION.md.
   */
  escalation?: EscalationOptions;
  /** Off by default: how often the same value (e-mail, account...) may pass, see `limitBy` in verify(). */
  limits?: Record<string, LimitOptions>;
  /** Challenge lifetime in seconds, 30..600. Default 120. */
  challengeTtl?: number;
  /** Implied hashes per second above which the score drops (native/GPU solver). */
  maxHashRate?: number;
  /** Faster than this from challenge to verification (ms) lowers the score. Default 1000. */
  minHumanMs?: number;
  /**
   * Behind reverse proxies only: true (= 1) or the number of proxies in front of the app. The client
   * IP is then read from X-Forwarded-For counting from the right. Never enable without a proxy.
   */
  trustProxy?: boolean | number;
  /** "closed" (default): a missing response fails. "open": a MISSING response passes at minimum score; an invalid one never does. */
  failMode?: "closed" | "open";
  /** Optional ML-DSA-65 pass tokens (POST answer endpoint) for split deployments. */
  tokens?: { signingKeys: string | unknown[]; ttl?: number };
  /** Clock in ms, for tests. */
  now?: () => number;
  /** fetch used for Google's siteverify, for tests. */
  fetch?: typeof fetch;
}

export interface RequestContext {
  /** Client IP as your framework sees it. Without it (and without trustProxy) all clients share one bucket. */
  ip?: string;
}

export interface VerifyOptions {
  ip?: string;
  /** When given, the challenge must have been requested for this action. */
  action?: string;
  /** Values to count against `limits`, for example { email }. Counted only when everything else passed. */
  limitBy?: Record<string, string | undefined>;
}

export interface VerifyWithRecaptchaInput {
  qgateResponse: unknown;
  recaptchaResponse: unknown;
  recaptchaSecret: string;
  remoteip?: string;
  /** reCAPTCHA v3 only (ignored when Google returns no score). Default 0.5. */
  minRecaptchaScore?: number;
  /** Default 0.5. */
  minQgateScore?: number;
  action?: string;
  /** Values to count against `limits`. Counted only when both checks passed. */
  limitBy?: Record<string, string | undefined>;
  /** Check Google's `hostname` against `hostnames`. Default true; Google's test keys need false. */
  checkRecaptchaHostname?: boolean;
}

export interface VerifyWithRecaptchaResult {
  success: boolean;
  qgate: VerifyResult;
  recaptcha: RecaptchaResult | null;
  "error-codes": ErrorCode[];
}

const hashKey = (prefix: string, v: string) =>
  `${prefix}${bytesToHex(sha256(new TextEncoder().encode(v))).slice(0, 40)}`;

function fail(code: ErrorCode, extra: Partial<VerifyResult> = {}): VerifyResult {
  return { success: false, score: 0, action: "", hostname: "", challenge_ts: "", "error-codes": [code], ...extra };
}

const SOLUTION_ERRORS: Record<string, ErrorCode> = {
  malformed: "invalid-input-response",
  "bad-signature": "bad-signature",
  expired: "timeout-or-duplicate",
  "wrong-site": "invalid-input-response",
  "wrong-hostname": "hostname-mismatch",
  "insufficient-work": "insufficient-work",
};

export function createQgate(options: QgateOptions) {
  // `secret` may also be a comma-separated list "new,old" (base64url never contains a comma).
  const rawSecrets =
    options.secrets ??
    (typeof options.secret === "string"
      ? options.secret.split(",")
      : options.secret !== undefined
        ? [options.secret]
        : []);
  if (rawSecrets.length === 0)
    throw new QgateConfigError("qgate: secret is missing (generate one with: npx qgate keygen)");
  const keys = rawSecrets.map((s, i) => parseSecret(s, i === 0 ? "secret" : `secrets[${i}]`));
  if (!Array.isArray(options.hostnames) || options.hostnames.length === 0)
    throw new QgateConfigError("qgate: hostnames is required (the hostnames your forms are served on)");
  const hostnames = options.hostnames.map(normaliseHostname);
  const difficulty = options.difficulty ?? 18;
  if (!Number.isInteger(difficulty) || difficulty < 12 || difficulty > 22)
    throw new QgateConfigError("qgate: difficulty must be an integer in 12..22");
  const ttl = options.challengeTtl ?? 120;
  if (!Number.isInteger(ttl) || ttl < 30 || ttl > 600)
    throw new QgateConfigError("qgate: challengeTtl must be 30..600 s");
  const maxHashRate = options.maxHashRate ?? DEFAULT_MAX_HASH_RATE;
  const minHumanMs = options.minHumanMs ?? 1000;
  const trustProxy = options.trustProxy === true ? 1 : typeof options.trustProxy === "number" ? options.trustProxy : 0;
  if (!Number.isInteger(trustProxy) || trustProxy < 0 || trustProxy > 10)
    throw new QgateConfigError("qgate: trustProxy must be a boolean or a number of proxies (0..10)");
  let warnedNoIp = false;
  const failMode = options.failMode ?? "closed";
  if (failMode !== "closed" && failMode !== "open")
    throw new QgateConfigError('qgate: failMode must be "closed" or "open"');
  if (!options.store && typeof process !== "undefined" && process.env?.NODE_ENV === "production")
    console.warn(
      "qgate: using memoryStore() in production. It is per process: with more than one instance a response can be replayed once per instance. Pass redisStore() or sqlStore().",
    );
  const store = options.store ?? memoryStore();
  const now = options.now ?? Date.now;
  const escalation = options.escalation
    ? createEscalation(options.escalation, { difficulty, ttl, keys, store, now })
    : null;
  const allow = createLimits(options.limits ?? {}, { key: keys[0] as Uint8Array, store });
  const signingKeys: SigningKey[] | null = options.tokens ? parseSigningKeys(options.tokens.signingKeys) : null;
  const tokenTtl = options.tokens?.ttl ?? 120;
  const ownPublicKeys: Record<string, Uint8Array> = Object.fromEntries(
    (signingKeys ?? []).map((k) => [k.kid, k.publicKey]),
  );

  /** Per-IP limit and difficulty. Without a client IP nothing is shared: no limit, no bump (S2). */
  async function workFor(ip: string | null): Promise<Work> {
    if (ip === null) {
      if (!warnedNoIp) {
        warnedNoIp = true;
        console.warn(
          "qgate: no client IP for the challenge endpoint, so per-IP rate limits are off. Pass { ip } as the second argument, or set trustProxy behind a proxy.",
        );
      }
      return { difficulty, ttl };
    }
    if (escalation) return escalation.workFor(ip);
    const n = await store.hit(hashKey(`r:${Math.floor(now() / 60_000)}:`, ipBucket(ip)), 120);
    if (n > HARD_LIMIT_PER_MINUTE) throw new HttpFailure(429, "rate-limited");
    let d = difficulty;
    if (n > 30) d += 2;
    if (n > 120) d += 2;
    if (n > 600) d += 2;
    return { difficulty: Math.min(d, 24), ttl };
  }

  /** GET {endpoint}?action=login -> { challenge, difficulty, expiresAt }. */
  async function challengeHandler(req: Request, ctx: RequestContext = {}): Promise<Response> {
    try {
      if (req.method !== "GET") return jsonResponse({ error: "bad-request" }, 405);
      const hostname = requestHostname(req.headers, trustProxy);
      if (!hostnameAllowed(hostnames, hostname)) throw new HttpFailure(403, "hostname-mismatch");
      const actionParam = new URL(req.url).searchParams.get("action");
      const action = actionParam === null || actionParam === "" ? DEFAULT_ACTION : actionParam;
      if (!ACTION_RE.test(action)) throw new HttpFailure(400, "bad-request");
      const work = await workFor(clientIp(req.headers, trustProxy, ctx.ip));
      const t = now();
      const { challenge, payload } = issueChallenge({
        hmacKey: keys[0] as Uint8Array,
        siteKey: SITE,
        hostname,
        difficulty: work.difficulty,
        ttlSeconds: work.ttl,
        now: Math.floor(t / 1000),
        nowMs: t,
        action,
      });
      return jsonResponse({ challenge, difficulty: work.difficulty, expiresAt: payload.exp });
    } catch (e) {
      if (e instanceof HttpFailure) return jsonResponse({ error: e.code }, e.status, e.headers);
      throw e;
    }
  }

  /** MAC first (with each secret, for rotation), then schema, hostname allow-list and work. */
  function checkSolution(challenge: string, nonce: string): VerifySolutionResult {
    let last: VerifySolutionResult = { ok: false, error: "bad-signature" };
    for (const hmacKey of keys) {
      last = verifySolution({
        hmacKey,
        challenge,
        nonce,
        expectedSiteKey: SITE,
        expectedHostname: (h) => hostnameAllowed(hostnames, h),
        now: Math.floor(now() / 1000),
      });
      if (last.ok || last.error !== "bad-signature") break;
    }
    return last;
  }

  function scoreOf(payload: ChallengePayload, nonce: string, signals: unknown): number {
    const issuedMs = payload.ims ?? payload.iat * 1000;
    return computeScore({ signals, nonce: Number(nonce), elapsedMs: now() - issuedMs, maxHashRate, minHumanMs }).score;
  }

  function decodeResponse(response: string): { c: string; n: string; s: unknown } | null {
    try {
      const o = parseJsonObject(new TextDecoder("utf-8", { fatal: true }).decode(fromB64url(response)));
      if (typeof o.c !== "string" || typeof o.n !== "string" || !/^[0-9]{1,16}$/.test(o.n)) return null;
      return { c: o.c, n: o.n, s: o.s };
    } catch {
      return null;
    }
  }

  /** Applies `limits` to a submission that passed everything else. */
  async function withLimits(v: VerifyResult, limitBy: VerifyOptions["limitBy"]): Promise<VerifyResult> {
    if (!v.success || !limitBy || (await allow(limitBy))) return v;
    return { ...v, success: false, "error-codes": ["limit-exceeded"] };
  }

  /** Verifies the `qgate-response` form field. Single use: a second call with the same value fails. */
  async function verify(response: unknown, opts: VerifyOptions = {}): Promise<VerifyResult> {
    return withLimits(await verifyResponse(response, opts), opts.limitBy);
  }

  async function verifyResponse(response: unknown, opts: VerifyOptions): Promise<VerifyResult> {
    if (opts.action !== undefined && !ACTION_RE.test(opts.action)) throw new QgateConfigError("qgate: invalid action");
    if (response === undefined || response === null || response === "") {
      return failMode === "open"
        ? {
            success: true,
            score: MIN_SCORE,
            action: "",
            hostname: "",
            challenge_ts: "",
            "error-codes": ["missing-input-response"],
          }
        : fail("missing-input-response");
    }
    if (typeof response !== "string" || response.length > 4096) return fail("invalid-input-response");
    const r = decodeResponse(response);
    if (!r) return fail("invalid-input-response");
    const v = checkSolution(r.c, r.n);
    if (!v.ok) return fail(SOLUTION_ERRORS[v.error] ?? "invalid-input-response");
    const p = v.payload;
    const action = p.act ?? DEFAULT_ACTION;
    const base = { action, hostname: p.hn, challenge_ts: new Date(p.ims ?? p.iat * 1000).toISOString() };
    if (opts.action !== undefined && opts.action !== action) return fail("action-mismatch", base);
    // Consume only after every check passed, so garbage cannot fill the store; the key is a hash.
    if (!(await store.claim(hashKey("c:", p.cid), Math.max(1, p.exp - Math.floor(now() / 1000) + 5))))
      return fail("timeout-or-duplicate", base);
    const score = scoreOf(p, r.n, r.s);
    if (score < 0.5 && opts.ip) await escalation?.strike(opts.ip);
    return { success: true, score, ...base, "error-codes": [] };
  }

  /** The "extension" path: Google's siteverify and qGATE in one call. Success only if both pass. */
  async function verifyWithRecaptcha(input: VerifyWithRecaptchaInput): Promise<VerifyWithRecaptchaResult> {
    if (typeof input.recaptchaSecret !== "string" || input.recaptchaSecret === "")
      throw new QgateConfigError("qgate: recaptchaSecret is required");
    const minQ = input.minQgateScore ?? 0.5;
    const minR = input.minRecaptchaScore ?? 0.5;
    const [q, rc] = await Promise.all([
      verify(input.qgateResponse, { ip: input.remoteip, action: input.action }),
      verifyRecaptcha({
        secret: input.recaptchaSecret,
        response: input.recaptchaResponse,
        remoteip: input.remoteip,
        fetch: options.fetch,
      }),
    ]);
    const errors: ErrorCode[] = [...q["error-codes"]];
    const missingButOpen = q.success && q["error-codes"].includes("missing-input-response");
    let ok = q.success;
    if (q.success && !missingButOpen && q.score < minQ) {
      ok = false;
      errors.push("low-score");
    }
    if (rc.status === "unreachable") {
      ok = false;
      errors.push("recaptcha-unreachable");
    } else {
      const g = rc.result;
      let gOk = g?.success === true;
      if (gOk && typeof g?.score === "number" && g.score < minR) gOk = false;
      if (gOk && input.action !== undefined && typeof g?.action === "string" && g.action !== input.action) gOk = false;
      if (
        gOk &&
        input.checkRecaptchaHostname !== false &&
        typeof g?.hostname === "string" &&
        !hostnameAllowed(hostnames, g.hostname)
      )
        gOk = false;
      if (!gOk) {
        ok = false;
        // Not for an expired or missing answer (people do that) nor for a wrong secret (our fault).
        const rejected = g?.success === true || g?.["error-codes"]?.includes("invalid-input-response");
        if (rejected && input.remoteip) await escalation?.strike(input.remoteip);
        errors.push("recaptcha-failed");
      }
    }
    if (ok && input.limitBy && !(await allow(input.limitBy))) {
      ok = false;
      errors.push("limit-exceeded");
    }
    return { success: ok, qgate: q, recaptcha: rc.result, "error-codes": errors };
  }

  /** Token mode: POST {challenge, nonce, signals} -> { token, expiresAt } (ML-DSA-65). */
  async function answerHandler(req: Request, ctx: RequestContext = {}): Promise<Response> {
    try {
      if (!signingKeys) return jsonResponse({ error: "bad-request" }, 404);
      if (req.method !== "POST") return jsonResponse({ error: "bad-request" }, 405);
      const hostname = requestHostname(req.headers, trustProxy);
      if (!hostnameAllowed(hostnames, hostname)) throw new HttpFailure(403, "hostname-mismatch");
      const ip = clientIp(req.headers, trustProxy, ctx.ip);
      if (ip !== null) {
        const n = await store.hit(hashKey(`a:${Math.floor(now() / 60_000)}:`, ipBucket(ip)), 120);
        if (n > HARD_LIMIT_PER_MINUTE) throw new HttpFailure(429, "rate-limited");
      }
      const body = await readJsonBody(req);
      if (typeof body.challenge !== "string" || typeof body.nonce !== "string" || !/^[0-9]{1,16}$/.test(body.nonce))
        throw new HttpFailure(400, "bad-request");
      const v = checkSolution(body.challenge, body.nonce);
      if (!v.ok) {
        const code =
          v.error === "expired"
            ? "challenge-expired"
            : v.error === "insufficient-work"
              ? "insufficient-work"
              : v.error === "wrong-hostname"
                ? "hostname-mismatch"
                : "invalid-challenge";
        throw new HttpFailure(code === "hostname-mismatch" ? 403 : 400, code);
      }
      const p = v.payload;
      if (p.hn !== hostname) throw new HttpFailure(403, "hostname-mismatch");
      if (!(await store.claim(hashKey("c:", p.cid), Math.max(1, p.exp - Math.floor(now() / 1000) + 5))))
        throw new HttpFailure(400, "duplicate-challenge");
      const t = Math.floor(now() / 1000);
      const token = issuePassToken({
        key: signingKeys[0] as SigningKey,
        siteKey: SITE,
        hostname: p.hn,
        score: scoreOf(p, body.nonce, body.signals),
        action: p.act ?? DEFAULT_ACTION,
        ttlSeconds: tokenTtl,
        now: t,
      });
      return jsonResponse({ token, expiresAt: t + tokenTtl });
    } catch (e) {
      if (e instanceof HttpFailure) return jsonResponse({ error: e.code }, e.status);
      throw e;
    }
  }

  const tokenVerifier = createTokenVerifier({ publicKeys: ownPublicKeys, hostnames, store, now });

  return {
    challengeHandler,
    answerHandler,
    verify,
    verifyWithRecaptcha,
    /** Token mode: verifies a `qg1.` token (signature, hostname, action, expiry, single use). */
    verifyToken: async (token: unknown, opts: VerifyOptions = {}) =>
      withLimits(await tokenVerifier(token, opts), opts.limitBy),
    /** Public keys of the active signing keys, for verify-only services (JSON { kid: b64url }). */
    publicKeys: ownPublicKeys,
    failMode,
  };
}

export type Qgate = ReturnType<typeof createQgate>;

/** Verify-only service for token mode: needs the public keys, never the secret or signing keys. */
export function createTokenVerifier(opts: {
  publicKeys: string | Record<string, Uint8Array | string>;
  hostnames: string[];
  store?: Store;
  now?: () => number;
}) {
  const publicKeys = parsePublicKeys(opts.publicKeys);
  const hostnames = opts.hostnames.map(normaliseHostname);
  if (!opts.store && typeof process !== "undefined" && process.env?.NODE_ENV === "production")
    console.warn(
      "qgate: createTokenVerifier is using memoryStore() in production; with more than one instance a token can be replayed once per instance.",
    );
  const store = opts.store ?? memoryStore();
  const now = opts.now ?? Date.now;
  return async function verifyToken(token: unknown, vo: VerifyOptions = {}): Promise<VerifyResult> {
    if (token === undefined || token === null || token === "") return fail("missing-input-response");
    if (typeof token !== "string" || token.length > 8192) return fail("invalid-input-response");
    const t = Math.floor(now() / 1000);
    const r = verifyPassToken({ token, publicKeys, expectedSiteKey: SITE, now: t });
    if (!r.ok) {
      const map: Record<string, ErrorCode> = {
        "bad-signature": "bad-signature",
        expired: "timeout-or-duplicate",
        "unknown-key": "bad-signature",
      };
      return fail(map[r.error] ?? "invalid-input-response");
    }
    const p = r.payload;
    const action = p.act ?? DEFAULT_ACTION;
    const base = { action, hostname: p.hn, challenge_ts: new Date(p.iat * 1000).toISOString() };
    if (!hostnameAllowed(hostnames, p.hn)) return fail("hostname-mismatch", base);
    if (vo.action !== undefined && vo.action !== action) return fail("action-mismatch", base);
    if (!(await store.claim(hashKey("t:", p.jti), Math.max(1, p.exp - t + 10))))
      return fail("timeout-or-duplicate", base);
    return { success: true, score: p.sc, ...base, "error-codes": [] };
  };
}

/** Requests per IP per minute beyond which the endpoints answer 429. */
export const HARD_LIMIT_PER_MINUTE = 1200;
/** Default implied-hash-rate cap (H/s): see docs/BENCHMARKS.md for how it was set. */
export const DEFAULT_MAX_HASH_RATE = 20_000_000;
