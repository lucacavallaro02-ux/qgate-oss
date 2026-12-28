// Risk score in [0.1, 0.9]. Client-side signals are forgeable, so they can only LOWER the score;
// the weight is on what the server measures itself (R1, docs/THREAT_MODEL.md):
//  - implied hash rate (nonce+1)/elapsed: the browser searches nonces sequentially from 0, so this is
//    a lower bound on the solver's speed; far above any browser means a native/GPU solver;
//  - time from challenge issuance to verification: a person needs more than about a second.
// PoW raises the cost of each attempt; it is not proof of humanity.

export const MIN_SCORE = 0.1;
export const MAX_SCORE = 0.9;

export interface Signals {
  webdriver: boolean;
  headless: boolean;
  interactions: number;
}

/** Strict parse: every field required, nothing extra. Anything else = null (scored as suspicious). */
export function parseSignals(raw: unknown): Signals | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const keys = Object.keys(o);
  if (keys.length !== 3 || !keys.every((k) => k === "webdriver" || k === "headless" || k === "interactions"))
    return null;
  if (typeof o.webdriver !== "boolean" || typeof o.headless !== "boolean") return null;
  if (typeof o.interactions !== "number" || !Number.isSafeInteger(o.interactions) || o.interactions < 0) return null;
  return { webdriver: o.webdriver, headless: o.headless, interactions: Math.min(o.interactions, 100_000) };
}

export interface ScoreInput {
  signals: unknown;
  /** The nonce the client found (sequential search from 0). */
  nonce: number;
  /** Server-measured milliseconds from challenge issuance to now. */
  elapsedMs: number;
  maxHashRate: number;
  minHumanMs: number;
}

export interface ScoreResult {
  score: number;
  /** Implied hashes per second (lower bound on the solver's real speed). */
  impliedHashRate: number;
  reasons: string[];
}

export function computeScore(i: ScoreInput): ScoreResult {
  const reasons: string[] = [];
  const elapsed = Math.max(1, i.elapsedMs);
  const impliedHashRate = ((i.nonce + 1) / elapsed) * 1000;
  const sig = parseSignals(i.signals);
  if (!sig) return { score: MIN_SCORE, impliedHashRate, reasons: ["signals-invalid"] };
  let score = MAX_SCORE;
  if (sig.webdriver) {
    score -= 0.8;
    reasons.push("webdriver");
  }
  if (sig.headless) {
    score -= 0.7;
    reasons.push("headless");
  }
  if (impliedHashRate > i.maxHashRate) {
    score -= 0.5;
    reasons.push("native-solver");
  }
  if (i.elapsedMs < i.minHumanMs) {
    score -= 0.3;
    reasons.push("too-fast");
  }
  if (sig.interactions === 0) {
    score -= 0.1;
    reasons.push("no-interaction");
  }
  return { score: Math.max(MIN_SCORE, Math.min(MAX_SCORE, Math.round(score * 10) / 10)), impliedHashRate, reasons };
}
