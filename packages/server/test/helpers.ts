import { b64url, solveChallenge } from "@qgate/protocol";
import { generateSecret } from "../src/keys.ts";

export const SECRET = generateSecret();
export const HOST = "example.com";
export const human = { webdriver: false, headless: false, interactions: 7 };

export function clock(start = 1_800_000_000_000) {
  const c = { t: start, now: () => c.t };
  return c;
}

export function req(
  path = "/qgate/challenge",
  init: { headers?: Record<string, string>; method?: string; body?: string } = {},
) {
  return new Request(`https://${HOST}${path}`, {
    method: init.method ?? "GET",
    headers: { host: HOST, "sec-fetch-site": "same-origin", ...init.headers },
    ...(init.body !== undefined ? { body: init.body } : {}),
  });
}

export function responseFor(challenge: string, signals: unknown = human, nonce?: string): string {
  const n = nonce ?? solveChallenge(challenge);
  return b64url(new TextEncoder().encode(JSON.stringify({ c: challenge, n, s: signals })));
}
