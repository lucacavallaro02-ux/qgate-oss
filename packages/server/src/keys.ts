// Key material: parsing, sanity checks and generation (CSPRNG only).
import { randomBytes } from "node:crypto";
import { b64url, fromB64url, generateSigningKey, type SigningKey } from "@qgate/protocol";

/**
 * Values that appear in docs, tests or examples. Refused at startup so nobody ships a copied key.
 * Every placeholder we publish must be listed here (the test suite checks the docs for others).
 */
export const PUBLISHED_EXAMPLE_SECRETS: readonly string[] = [
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "REPLACE_WITH_OUTPUT_OF_npx_qgate_keygen",
  "your-secret-here",
];

export class QgateConfigError extends Error {
  override name = "QgateConfigError";
}

/** Decodes and checks one secret: >= 32 bytes, not low-entropy, not a published example value. */
export function parseSecret(value: unknown, name = "secret"): Uint8Array {
  if (typeof value !== "string" || value.trim() === "")
    throw new QgateConfigError(`qgate: ${name} is missing (generate one with: npx qgate keygen)`);
  const v = value.trim();
  if (PUBLISHED_EXAMPLE_SECRETS.includes(v)) throw new QgateConfigError(`qgate: ${name} is a published example value`);
  let bytes: Uint8Array;
  try {
    bytes = fromB64url(v);
  } catch {
    throw new QgateConfigError(`qgate: ${name} must be base64url`);
  }
  if (bytes.length < 32) throw new QgateConfigError(`qgate: ${name} must be at least 32 bytes`);
  // 32 random bytes have ~28 distinct values on average; < 16 means a pattern, not randomness.
  if (new Set(bytes).size < 16) throw new QgateConfigError(`qgate: ${name} looks low-entropy; use npx qgate keygen`);
  return bytes;
}

export function generateSecret(): string {
  return b64url(new Uint8Array(randomBytes(32)));
}

/** JSON `[{ "kid": "...", "seed": "<b64url 32 bytes>" }, ...]`, first = active signer. */
export function parseSigningKeys(value: unknown): SigningKey[] {
  let list: unknown = value;
  if (typeof value === "string") {
    try {
      list = JSON.parse(value);
    } catch {
      throw new QgateConfigError("qgate: signing keys must be JSON");
    }
  }
  if (!Array.isArray(list) || list.length === 0)
    throw new QgateConfigError("qgate: signing keys must be a non-empty array");
  const seen = new Set<string>();
  return list.map((k: unknown, i) => {
    if (typeof k !== "object" || k === null) throw new QgateConfigError(`qgate: signing key ${i} is invalid`);
    const { kid, seed } = k as { kid?: unknown; seed?: unknown };
    if (typeof kid !== "string" || !/^[A-Za-z0-9_-]{1,32}$/.test(kid) || seen.has(kid))
      throw new QgateConfigError(`qgate: signing key ${i} needs a unique kid ([A-Za-z0-9_-]{1,32})`);
    seen.add(kid);
    const bytes = parseSecret(seed, `signing key ${kid} seed`);
    return generateSigningKey(kid, bytes.slice(0, 32));
  });
}

/** JSON `{ "<kid>": "<b64url ML-DSA-65 public key>" }` for verify-only services. */
export function parsePublicKeys(value: unknown): Record<string, Uint8Array> {
  let obj: unknown = value;
  if (typeof value === "string") {
    try {
      obj = JSON.parse(value);
    } catch {
      throw new QgateConfigError("qgate: public keys must be JSON");
    }
  }
  if (typeof obj !== "object" || obj === null || Array.isArray(obj))
    throw new QgateConfigError("qgate: public keys must be an object { kid: key }");
  const out: Record<string, Uint8Array> = Object.create(null) as Record<string, Uint8Array>;
  for (const [kid, pk] of Object.entries(obj)) {
    if (typeof pk === "string") out[kid] = fromB64url(pk);
    else if (pk instanceof Uint8Array) out[kid] = pk;
    else throw new QgateConfigError(`qgate: public key ${kid} is invalid`);
    if (out[kid]?.length !== 1952) throw new QgateConfigError(`qgate: public key ${kid} is not an ML-DSA-65 key`);
  }
  return out;
}

export function newSigningKeyEntry(kid?: string): { kid: string; seed: string } {
  return { kid: kid ?? `k${new Date().toISOString().slice(0, 10).replaceAll("-", "")}`, seed: generateSecret() };
}

export function publicKeysJson(keys: SigningKey[]): string {
  return JSON.stringify(Object.fromEntries(keys.map((k) => [k.kid, b64url(k.publicKey)])));
}
