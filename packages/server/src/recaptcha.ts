// Google reCAPTCHA siteverify, called from the adopter's server exactly as they already do.
// qGATE never talks to Google from the browser and never touches window.grecaptcha.

export const SITEVERIFY_URL = "https://www.google.com/recaptcha/api/siteverify";

/** The fields of Google's answer that qGATE reads (v2 and v3). */
export interface RecaptchaResult {
  success: boolean;
  score?: number;
  action?: string;
  hostname?: string;
  challenge_ts?: string;
  "error-codes"?: string[];
}

export type RecaptchaOutcome = { status: "ok"; result: RecaptchaResult } | { status: "unreachable"; result: null };

export async function verifyRecaptcha(input: {
  secret: string;
  response: unknown;
  remoteip?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}): Promise<RecaptchaOutcome> {
  if (typeof input.response !== "string" || input.response === "" || input.response.length > 8192)
    return { status: "ok", result: { success: false, "error-codes": ["missing-input-response"] } };
  const body = new URLSearchParams({ secret: input.secret, response: input.response });
  if (input.remoteip) body.set("remoteip", input.remoteip);
  const f = input.fetch ?? fetch;
  let res: Response;
  try {
    res = await f(SITEVERIFY_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(input.timeoutMs ?? 5000),
    });
  } catch {
    return { status: "unreachable", result: null };
  }
  if (!res.ok) return { status: "unreachable", result: null };
  let j: unknown;
  try {
    j = await res.json();
  } catch {
    return { status: "unreachable", result: null };
  }
  if (typeof j !== "object" || j === null) return { status: "unreachable", result: null };
  const o = j as Record<string, unknown>;
  return {
    status: "ok",
    result: {
      success: o.success === true,
      ...(typeof o.score === "number" ? { score: o.score } : {}),
      ...(typeof o.action === "string" ? { action: o.action } : {}),
      ...(typeof o.hostname === "string" ? { hostname: o.hostname } : {}),
      ...(typeof o.challenge_ts === "string" ? { challenge_ts: o.challenge_ts } : {}),
      ...(Array.isArray(o["error-codes"])
        ? { "error-codes": o["error-codes"].filter((x) => typeof x === "string") }
        : {}),
    },
  };
}
