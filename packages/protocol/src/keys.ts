// API key generation and storage helpers.
//
// Each site has a public site key (embedded in HTML) and a secret key (used by
// the customer's backend to call /v1/siteverify). Secret keys are shown once
// and stored only as a SHA3-256 hash: they are 256-bit random values, so a
// fast hash is sufficient (unlike passwords, which use Argon2id).

import { sha3_256 } from "@noble/hashes/sha3.js";
import { randomBytes } from "@noble/hashes/utils.js";
import { b64url, equalBytes, fromB64url, utf8 } from "./encoding.ts";

export interface NewSiteKeys {
  siteKey: string;
  secretKey: string;
  secretKeyHash: string;
}

export function generateSiteKeys(): NewSiteKeys {
  const siteKey = `qgpk_${b64url(randomBytes(18))}`;
  const secretKey = `qgsk_${b64url(randomBytes(32))}`;
  return { siteKey, secretKey, secretKeyHash: hashSecretKey(secretKey) };
}

export function hashSecretKey(secretKey: string): string {
  return b64url(sha3_256(utf8(secretKey)));
}

export function checkSecretKey(secretKey: string, storedHash: string): boolean {
  try {
    return equalBytes(fromB64url(hashSecretKey(secretKey)), fromB64url(storedHash));
  } catch {
    return false;
  }
}
