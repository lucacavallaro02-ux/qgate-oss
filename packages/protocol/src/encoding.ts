// Small, dependency-free helpers for base64url and UTF-8. Portable: no Node Buffer, so the
// protocol also runs in browsers, Deno, Bun and edge workers.

const enc = new TextEncoder();
const dec = new TextDecoder("utf-8", { fatal: true });

export const utf8 = (s: string): Uint8Array => enc.encode(s);
export const fromUtf8 = (b: Uint8Array): string => dec.decode(b);

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const LOOKUP = new Int16Array(128).fill(-1);
for (let i = 0; i < ALPHABET.length; i++) LOOKUP[ALPHABET.charCodeAt(i)] = i;

const ch = (n: number): string => ALPHABET.charAt(n & 63);

/** RFC 4648 §5 base64url, no padding. */
export function b64url(bytes: Uint8Array): string {
  let out = "";
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = ((bytes[i] ?? 0) << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += ch(n >>> 18) + ch(n >>> 12) + ch(n >>> 6) + ch(n);
  }
  const rem = bytes.length - i;
  if (rem === 1) {
    const n = (bytes[i] ?? 0) << 16;
    out += ch(n >>> 18) + ch(n >>> 12);
  } else if (rem === 2) {
    const n = ((bytes[i] ?? 0) << 16) | ((bytes[i + 1] ?? 0) << 8);
    out += ch(n >>> 18) + ch(n >>> 12) + ch(n >>> 6);
  }
  return out;
}

/** Strict decoder: rejects characters outside the alphabet, padding and impossible lengths. */
export function fromB64url(s: string): Uint8Array {
  if (s.length % 4 === 1) throw new Error("invalid base64url");
  const out = new Uint8Array(Math.floor((s.length * 3) / 4));
  let bits = 0;
  let acc = 0;
  let o = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    const v = c < 128 ? (LOOKUP[c] ?? -1) : -1;
    if (v < 0) throw new Error("invalid base64url");
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (acc >>> bits) & 0xff;
    }
  }
  // Non-canonical trailing bits (e.g. "AB" vs "AA" decoding to the same byte) are rejected.
  if ((acc & ((1 << bits) - 1)) !== 0) throw new Error("invalid base64url");
  return out.subarray(0, o);
}

export function b64urlJson(value: unknown): string {
  return b64url(utf8(JSON.stringify(value)));
}

export function parseB64urlJson<T>(s: string): T {
  return JSON.parse(fromUtf8(fromB64url(s))) as T;
}

/** Constant-time comparison of two byte arrays. */
export function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

export const isInt = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);
export const isStr = (v: unknown, max = 512): v is string => typeof v === "string" && v.length <= max;
