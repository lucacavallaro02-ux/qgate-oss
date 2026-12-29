// `qgate serve`: a small HTTP sidecar for non-Node backends (PHP, Python, Ruby, ...). The adopter's
// reverse proxy routes /qgate/* to it; their backend calls POST /verify on loopback, shaped like
// Google's siteverify.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import http from "node:http";
import { timingSafeEqual } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createQgate } from "./index.ts";
import { parseJsonObject } from "./http.ts";
import { readNodeBody, sendResponse, toRequest } from "./node.ts";
import type { EscalationOptions } from "./escalation.ts";
import { QgateConfigError } from "./keys.ts";
import type { LimitOptions } from "./limits.ts";
import { memoryStore, redisStore, type RedisLike, type Store } from "./store.ts";

export interface SidecarOptions {
  port: number;
  host: string;
  env: Record<string, string | undefined>;
  /** Directory holding qgate.js and qgate-worker.js. */
  browserDir?: string;
}

const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

async function storeFromEnv(env: SidecarOptions["env"]): Promise<{ store: Store; close?: () => Promise<void> }> {
  const url = env.REDIS_URL;
  if (!url) return { store: memoryStore() };
  let mod: { Redis: new (url: string) => RedisLike & { quit(): Promise<unknown> } };
  try {
    mod = (await import("ioredis")) as unknown as typeof mod;
  } catch {
    throw new QgateConfigError(
      "qgate: REDIS_URL is set but the optional dependency ioredis is not installed (npm i ioredis)",
    );
  }
  const client = new mod.Redis(url);
  return {
    store: redisStore(client),
    close: async () => {
      await client.quit();
    },
  };
}

/** A JSON object from an environment variable, or undefined when it is not set. */
function objectFromEnv(env: SidecarOptions["env"], name: string): Record<string, unknown> | undefined {
  const text = env[name];
  if (!text) return undefined;
  try {
    return parseJsonObject(text);
  } catch {
    throw new QgateConfigError(`qgate: ${name} must be a JSON object`);
  }
}

export async function startSidecar(o: SidecarOptions): Promise<http.Server> {
  const env = o.env;
  const hostnames = (env.QGATE_HOSTNAMES ?? "")
    .split(",")
    .map((h) => h.trim())
    .filter(Boolean);
  const { store, close } = await storeFromEnv(env);
  const verifySecret = env.QGATE_VERIFY_SECRET || undefined;
  const qgate = createQgate({
    secret: env.QGATE_SECRET,
    hostnames,
    store,
    // The sidecar is only reachable through the adopter's proxy (it binds loopback by default).
    trustProxy: env.QGATE_TRUST_PROXY === undefined ? 1 : Number(env.QGATE_TRUST_PROXY),
    ...(env.QGATE_DIFFICULTY ? { difficulty: Number(env.QGATE_DIFFICULTY) } : {}),
    ...(env.QGATE_FAIL_MODE === "open" ? { failMode: "open" as const } : {}),
    // Values are validated by createQgate.
    escalation: objectFromEnv(env, "QGATE_ESCALATION") as EscalationOptions | undefined,
    limits: objectFromEnv(env, "QGATE_LIMITS") as Record<string, LimitOptions> | undefined,
    ...(env.QGATE_SIGNING_KEYS ? { tokens: { signingKeys: env.QGATE_SIGNING_KEYS } } : {}),
  });
  // src/sidecar.ts in the repo, dist/server/src/sidecar.js in the npm package.
  const dir =
    o.browserDir ??
    [new URL("../browser/", import.meta.url), new URL("../../../browser/", import.meta.url)]
      .map((u) => fileURLToPath(u))
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed candidate directories of this package
      .find((d) => existsSync(join(d, "qgate.js"))) ??
    fileURLToPath(new URL("../browser/", import.meta.url));
  const files: Record<string, string> = {};
  for (const name of ["qgate.js", "qgate-worker.js"]) {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed file names in the package's browser/ directory
    files[`/qgate/${name}`] = await readFile(join(dir, name), "utf8");
  }

  const json = (res: http.ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    });
    res.end(JSON.stringify(body));
  };

  const server = http.createServer((req, res) => {
    void (async () => {
      const path = new URL(req.url ?? "/", "http://sidecar.invalid").pathname;
      const ip = req.socket.remoteAddress ?? "";
      if (req.method === "GET" && Object.hasOwn(files, path)) {
        res.writeHead(200, {
          "content-type": "text/javascript; charset=utf-8",
          "cache-control": "public, max-age=3600",
          "x-content-type-options": "nosniff",
        });
        res.end(files[path]);
        return;
      }
      // The socket address is the fallback when the proxy sent no X-Forwarded-For (S2).
      if (path === "/qgate/challenge") return sendResponse(res, await qgate.challengeHandler(toRequest(req), { ip }));
      if (path === "/qgate/answer") {
        const body = req.method === "POST" ? await readNodeBody(req) : undefined;
        return sendResponse(res, await qgate.answerHandler(toRequest(req, body), { ip }));
      }
      if (path === "/verify" && req.method === "POST") {
        const raw = new TextDecoder("utf-8", { fatal: true }).decode(await readNodeBody(req));
        const ct = req.headers["content-type"] ?? "";
        let p: Record<string, unknown>;
        if (/^application\/json/i.test(ct)) p = parseJsonObject(raw);
        else p = Object.fromEntries(new URLSearchParams(raw));
        if (verifySecret) {
          if (typeof p.secret !== "string" || !safeEqual(p.secret, verifySecret))
            return json(res, 403, { success: false, "error-codes": ["invalid-input-secret"] });
        } else if (!LOOPBACK.has(ip)) {
          return json(res, 403, { success: false, "error-codes": ["invalid-input-secret"] });
        }
        const action = typeof p.action === "string" && p.action !== "" ? p.action : undefined;
        const response = p.response;
        // limit_email=... counts against the "email" entry of QGATE_LIMITS.
        const limitBy = Object.fromEntries(
          Object.entries(p).flatMap(([k, v]) =>
            k.startsWith("limit_") && typeof v === "string" ? [[k.slice("limit_".length), v]] : [],
          ),
        );
        const opts = { action, limitBy, ...(typeof p.remoteip === "string" ? { ip: p.remoteip } : {}) };
        const r =
          typeof response === "string" && response.startsWith("qg1.") && env.QGATE_SIGNING_KEYS
            ? await qgate.verifyToken(response, opts)
            : await qgate.verify(response, opts);
        return json(res, 200, r);
      }
      json(res, 404, { error: "not-found" });
    })().catch((err: unknown) => {
      if (!res.headersSent) json(res, err instanceof QgateConfigError ? 400 : 400, { error: "bad-request" });
      else res.end();
    });
  });
  server.on("close", () => void close?.());
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(o.port, o.host, resolve);
  });
  return server;
}
