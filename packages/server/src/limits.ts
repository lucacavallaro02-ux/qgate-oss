// Limits on what a farm is after (docs/ESCALATION.md): how often the same e-mail, account, card... may pass,
// whatever address each request comes from. Only the site knows these values, so it passes them to verify().
import { createHmac } from "node:crypto";
import { QgateConfigError } from "./keys.ts";
import type { Store } from "./store.ts";

export interface LimitOptions {
  /** Submissions with the same value that may pass per window. */
  max: number;
  /** Window in seconds from the first one, 60..2592000 (30 days). */
  windowSeconds: number;
}

/** One spelling per value: case, spaces and, in e-mail addresses, "+tag" and Gmail's dots do not matter. */
export function normaliseLimitValue(value: string): string {
  const v = value.normalize("NFKC").trim().toLowerCase();
  const at = v.lastIndexOf("@");
  if (at <= 0) return v;
  const domain = v.slice(at + 1) === "googlemail.com" ? "gmail.com" : v.slice(at + 1);
  const user = v.slice(0, at).split("+")[0] || v.slice(0, at);
  return `${domain === "gmail.com" ? user.replaceAll(".", "") : user}@${domain}`;
}

export function createLimits(limits: Record<string, LimitOptions>, env: { key: Uint8Array; store: Store }) {
  const entries = new Map(Object.entries(limits));
  for (const [name, l] of entries)
    if (
      !/^[a-z][a-z0-9_]{0,31}$/.test(name) ||
      !Number.isInteger(l?.max) ||
      l.max < 1 ||
      !Number.isInteger(l.windowSeconds) ||
      l.windowSeconds < 60 ||
      l.windowSeconds > 2_592_000
    )
      throw new QgateConfigError(
        "qgate: limits must be { name: { max: >= 1, windowSeconds: 60..2592000 } }, names in lower case",
      );
  /** Counts one submission; false when any of its values is over its limit. Empty values are skipped. */
  return async function allow(values: Record<string, string | undefined>): Promise<boolean> {
    let ok = true;
    for (const [name, value] of Object.entries(values)) {
      const limit = entries.get(name);
      if (!limit) throw new QgateConfigError(`qgate: limitBy.${name} has no matching entry in limits`);
      if (typeof value !== "string" || value.trim() === "") continue;
      // Keyed hash: the store never holds an e-mail or account name that could be guessed back.
      const id = createHmac("sha256", env.key)
        .update(`limit:${name}:${normaliseLimitValue(value)}`)
        .digest("hex");
      if ((await env.store.hit(`l:${id.slice(0, 40)}`, limit.windowSeconds)) > limit.max) ok = false;
    }
    return ok;
  };
}
