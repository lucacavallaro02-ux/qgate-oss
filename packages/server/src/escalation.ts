// Experimental escalating work (docs/ESCALATION.md): every further request from the same address, network
// or known device within a window makes its exercise heavier, doubling each `step` requests, then refused.
//
// A farm can always look new (new address, cleared cookies), so being new is never an advantage: a device
// without history shares the count of its address. A device seen on an earlier day gets its own count.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { HttpFailure, ipBucket, networkBucket } from "./http.ts";
import { QgateConfigError } from "./keys.ts";
import type { Store } from "./store.ts";

export interface EscalationOptions {
  /** Requests at the base difficulty per address (or known device) and window. Default 30. */
  free?: number;
  /** After `free`, the work doubles every `step` requests. Default 10. */
  step?: number;
  /** Heaviest exercise, in bits, difficulty..28; beyond it requests get 429. Default 26. */
  maxDifficulty?: number;
  /** Length of the counting window in seconds, 60..86400. Default 3600. */
  windowSeconds?: number;
  /**
   * Recognise returning devices with a first-party cookie, so that people behind a shared address are
   * not charged for a farm on it. Off by default: it stores an identifier on the visitor's device.
   */
  devices?: boolean;
}

const COOKIE = "__Host-qgate";
const COOKIE_DAYS = 30;
const DAY_MS = 86_400_000;
const NETWORK_FACTOR = 4;
const KNOWN_FACTOR = 8;
const STRIKE_STEPS = 2;
/** Life of a challenge heavier than the base: the default 120 s may be too short to solve it. */
const HEAVY_TTL = 600;

export interface Work {
  difficulty: number;
  ttl: number;
  /** Set-Cookie value for a device without history (devices: true only). */
  cookie?: string;
}

export function createEscalation(
  options: EscalationOptions,
  env: { difficulty: number; ttl: number; keys: Uint8Array[]; store: Store; now: () => number },
) {
  const { difficulty, store, now } = env;
  const { free = 30, step = 10, maxDifficulty = 26, windowSeconds = 3600, devices = false } = options;
  const within = (v: number, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max;
  if (
    !within(free, 1, 100_000) ||
    !within(step, 1, 100_000) ||
    !within(maxDifficulty, difficulty, 28) ||
    !within(windowSeconds, 60, 86_400)
  )
    throw new QgateConfigError(
      "qgate: escalation needs free and step >= 1, maxDifficulty between difficulty and 28, windowSeconds 60..86400",
    );
  const windowMs = windowSeconds * 1000;
  const mac = (key: Uint8Array, text: string) => createHmac("sha256", key).update(text).digest();

  /** Counts one request and returns the extra bits its count calls for. */
  async function bitsFor(kind: string, id: string, factor: number): Promise<number> {
    // Keyed hash: the store never holds an address or a device id that could be guessed back.
    const name = mac(env.keys[0] as Uint8Array, `escalation:${kind}:${id}`)
      .toString("hex")
      .slice(0, 40);
    const n = await store.hit(`e:${Math.floor(now() / windowMs)}:${name}`, windowSeconds);
    return Math.max(0, Math.ceil((n - free * factor) / (step * factor)));
  }

  /** The id of a device with a valid cookie, and whether it has been around for a day. */
  function deviceOf(headers: Headers): { id: string; known: boolean } | null {
    const value = (headers.get("cookie") ?? "")
      .split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith(`${COOKIE}=`))
      ?.slice(COOKIE.length + 1);
    const m = /^([A-Za-z0-9_-]{22})\.([0-9]{1,16})\.([A-Za-z0-9_-]{43})$/.exec(value ?? "");
    if (!m) return null;
    const [, id = "", issued = "", tag = ""] = m;
    const given = Buffer.from(tag, "base64url"); // 43 characters: always 32 bytes
    if (!env.keys.some((k) => timingSafeEqual(given, mac(k, `device:${id}.${issued}`)))) return null;
    const age = now() - Number(issued);
    return age <= COOKIE_DAYS * DAY_MS ? { id, known: age >= DAY_MS } : null;
  }

  function newCookie(): string {
    const id = randomBytes(16).toString("base64url");
    const issued = String(now());
    const tag = mac(env.keys[0] as Uint8Array, `device:${id}.${issued}`).toString("base64url");
    const value = `${id}.${issued}.${tag}`;
    return `${COOKIE}=${value}; Path=/; Max-Age=${COOKIE_DAYS * 86_400}; Secure; HttpOnly; SameSite=Strict`;
  }

  return {
    async workFor(ip: string, headers: Headers): Promise<Work> {
      const device = devices ? deviceOf(headers) : null;
      const known = device?.known === true;
      const group = known ? "known-" : "";
      const factor = known ? KNOWN_FACTOR : 1;
      const extra = Math.max(
        ...(await Promise.all([
          ...(known ? [bitsFor("device", device.id, 1)] : []),
          bitsFor(`${group}ip`, ipBucket(ip), factor),
          bitsFor(`${group}net`, networkBucket(ip), factor * NETWORK_FACTOR),
        ])),
      );
      if (difficulty + extra > maxDifficulty) {
        const wait = Math.ceil((windowMs - (now() % windowMs)) / 1000);
        throw new HttpFailure(429, "rate-limited", { "retry-after": String(wait) });
      }
      return {
        difficulty: difficulty + extra,
        ttl: extra > 0 ? Math.max(env.ttl, HEAVY_TTL) : env.ttl,
        ...(devices && !device ? { cookie: newCookie() } : {}),
      };
    },
    /** A response that looked automated counts as several requests from its address. */
    async strike(ip: string): Promise<void> {
      for (let i = 0; i < STRIKE_STEPS * step; i++) await bitsFor("ip", ipBucket(ip), 1);
    },
  };
}
