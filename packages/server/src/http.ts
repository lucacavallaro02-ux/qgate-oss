// Request helpers shared by the Web and Node handlers: origin/hostname checks, client IP, JSON body.

export const JSON_HEADERS: Record<string, string> = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

export function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...headers } });
}

export class HttpFailure extends Error {
  status: number;
  code: string;
  headers: Record<string, string>;
  constructor(status: number, code: string, headers: Record<string, string> = {}) {
    super(code);
    this.headers = headers;
    this.status = status;
    this.code = code;
  }
}

/** Lower-cases and validates an allow-list entry: "example.com" or "*.example.com". */
export function normaliseHostname(h: string): string {
  const v = h.trim().toLowerCase().replace(/\.$/, "");
  const labels = (v.startsWith("*.") ? v.slice(2) : v).split(".");
  const okLabel = (l: string) => /^[a-z0-9-]{1,63}$/.test(l) && !l.startsWith("-") && !l.endsWith("-");
  if (v.length > 253 || labels.length === 0 || !labels.every(okLabel))
    throw new Error(`qgate: invalid hostname in allow-list: ${JSON.stringify(h)}`);
  return v;
}

export function hostnameAllowed(allow: readonly string[], hostname: string): boolean {
  const h = hostname.toLowerCase();
  return allow.some((a) => (a.startsWith("*.") ? h.endsWith(a.slice(1)) && h.length > a.length - 1 : a === h));
}

function hostOf(value: string): string | null {
  try {
    // Host header form: "example.com:8080" or "[::1]:3000".
    return new URL(`http://${value}`).hostname.replace(/^\[|\]$/g, "").toLowerCase();
  } catch {
    return null;
  }
}

/**
 * The hostname the browser is on: Origin when the browser sent one (it must be an http(s) origin),
 * else Host (X-Forwarded-Host only behind a trusted proxy). Never from the request body or query.
 * A Sec-Fetch-Site other than same-origin/none means another site is calling: refused.
 */
export function requestHostname(headers: Headers, trustProxy: number): string {
  const sfs = headers.get("sec-fetch-site");
  if (sfs !== null && sfs !== "same-origin" && sfs !== "none") throw new HttpFailure(403, "hostname-mismatch");
  const origin = headers.get("origin");
  if (origin !== null) {
    let u: URL;
    try {
      u = new URL(origin);
    } catch {
      throw new HttpFailure(403, "hostname-mismatch");
    }
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new HttpFailure(403, "hostname-mismatch");
    return u.hostname.toLowerCase();
  }
  // Right-most X-Forwarded-Host: the value our own proxy appended, not one the client wrote.
  const fwd = trustProxy > 0 ? headers.get("x-forwarded-host")?.split(",").at(-1)?.trim() : undefined;
  const host = fwd || headers.get("host");
  const h = host ? hostOf(host) : null;
  if (!h) throw new HttpFailure(403, "hostname-mismatch");
  return h;
}

/**
 * Client IP. With `trustProxy` (number of proxies in front of the app, true = 1) the address the
 * outermost trusted proxy saw is read from X-Forwarded-For, counting from the right (hops the client
 * wrote itself are on the left and are ignored). Else the explicit value (socket address). Else null.
 */
export function clientIp(headers: Headers, trustProxy: number, explicit?: string): string | null {
  if (trustProxy > 0) {
    const hops = (headers.get("x-forwarded-for") ?? "")
      .split(",")
      .map((h) => h.trim())
      .filter(Boolean);
    const ip = hops.at(-trustProxy);
    if (ip) return ip;
  }
  return explicit || null;
}

/** Rate-limit bucket: IPv4 as is, IPv6 aggregated to its /64 (one customer usually holds a whole /64). */
export function ipBucket(ip: string): string {
  const v = ip.replace(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i, "$1");
  if (!v.includes(":")) return v;
  const [head = "", tail = ""] = v.split("::");
  const h = head ? head.split(":") : [];
  const tl = tail ? tail.split(":") : [];
  const full = v.includes("::") ? [...h, ...Array<string>(Math.max(0, 8 - h.length - tl.length)).fill("0"), ...tl] : h;
  return `${full
    .slice(0, 4)
    .map((x) => (x || "0").toLowerCase().replace(/^0+(?=.)/, ""))
    .join(":")}::/64`;
}

/** The network an address belongs to: IPv4 /24, IPv6 /48 (what one customer or host usually rents). */
export function networkBucket(ip: string): string {
  const b = ipBucket(ip);
  return b.includes(":") ? `${b.split(":").slice(0, 3).join(":")}::/48` : `${b.split(".").slice(0, 3).join(".")}.0/24`;
}

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/** JSON.parse that refuses prototype-polluting keys and anything but a plain object at the top. */
export function parseJsonObject(text: string): Record<string, unknown> {
  const v: unknown = JSON.parse(text, (k, val: unknown) => {
    if (FORBIDDEN_KEYS.has(k)) throw new Error("forbidden key");
    return val;
  });
  if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Error("not an object");
  return v as Record<string, unknown>;
}

export const MAX_BODY = 8 * 1024;

export async function readJsonBody(req: Request): Promise<Record<string, unknown>> {
  const ct = req.headers.get("content-type") ?? "";
  if (!/^application\/json(\s*;|$)/i.test(ct)) throw new HttpFailure(400, "bad-request");
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > MAX_BODY) throw new HttpFailure(400, "bad-request");
  if (!req.body) throw new HttpFailure(400, "bad-request");
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) {
      await reader.cancel();
      throw new HttpFailure(400, "bad-request");
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(size);
  let o = 0;
  for (const c of chunks) {
    buf.set(c, o);
    o += c.byteLength;
  }
  try {
    return parseJsonObject(new TextDecoder("utf-8", { fatal: true }).decode(buf));
  } catch {
    throw new HttpFailure(400, "bad-request");
  }
}
