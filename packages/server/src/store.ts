// Replay protection and counters without any qGATE service. The adopter picks the store:
// memoryStore() is correct for ONE process; deployments with several instances need a shared
// store (redisStore, sqlStore or their own implementation of Store).

export interface Store {
  /** Atomically records `key` for `ttlSec`; resolves true only for the first caller (single use). */
  claim(key: string, ttlSec: number): Promise<boolean>;
  /** Increments a counter that expires `windowSec` after its first hit; resolves the new value. */
  hit(key: string, windowSec: number): Promise<number>;
}

export interface MemoryStoreOptions {
  /** Most live single-use claims kept. When full, new claims fail (closed) until old ones expire. Default 200 000. */
  maxClaims?: number;
  /** Most rate counters kept; the oldest are dropped first (only weakens rate limits). Default 100 000. */
  maxCounters?: number;
  /** Clock, for tests. */
  now?: () => number;
}

/**
 * In-process store. Single instance only: a second process does not see the claims of the first.
 * Claims and counters live in separate maps: counters (created by unauthenticated requests) can never
 * push out a live claim, so a used response cannot become valid again.
 */
export function memoryStore(opts: MemoryStoreOptions = {}): Store {
  const maxClaims = opts.maxClaims ?? 200_000;
  const maxCounters = opts.maxCounters ?? 100_000;
  const now = opts.now ?? Date.now;
  const claims = new Map<string, number>(); // key -> expiry (ms)
  const counters = new Map<string, { v: number; exp: number }>();
  let lastSweep = 0;
  let warned = false;
  // Drops expired entries at most once per second, so a full store does not cost a scan per request.
  const sweep = () => {
    const t = now();
    if (t - lastSweep < 1000) return;
    lastSweep = t;
    for (const [k, exp] of claims) if (exp <= t) claims.delete(k);
    for (const [k, e] of counters) if (e.exp <= t) counters.delete(k);
  };
  return {
    async claim(key, ttlSec) {
      const t = now();
      const exp = claims.get(key);
      if (exp !== undefined && exp > t) return false;
      if (claims.size >= maxClaims) {
        sweep();
        if (claims.size >= maxClaims) {
          if (!warned) {
            warned = true;
            console.warn("qgate: memoryStore claim map is full; failing closed until entries expire");
          }
          return false;
        }
      }
      claims.set(key, t + ttlSec * 1000);
      return true;
    },
    async hit(key, windowSec) {
      const t = now();
      const e = counters.get(key);
      if (e && e.exp > t) {
        e.v += 1;
        return e.v;
      }
      if (e) counters.delete(key);
      if (counters.size >= maxCounters) {
        sweep();
        // Still full: drop the oldest counters (Map keeps insertion order). Claims are untouched.
        while (counters.size >= maxCounters) {
          const first = counters.keys().next();
          if (first.done) break;
          counters.delete(first.value);
        }
      }
      counters.set(key, { v: 1, exp: t + windowSec * 1000 });
      return 1;
    },
  };
}

/** ioredis (`call`) or node-redis v4+ (`sendCommand`) client. */
export type RedisLike =
  | { call(command: string, ...args: (string | number)[]): Promise<unknown> }
  | { sendCommand(args: string[]): Promise<unknown> };

/** Shared store on Redis (or Valkey, Upstash, any RESP server). Keys are prefixed with `prefix`. */
export function redisStore(client: RedisLike, opts: { prefix?: string } = {}): Store {
  const prefix = opts.prefix ?? "qgate:";
  // ioredis has both `call` and a lower-level `sendCommand(Command)`: prefer `call` when present.
  const cmd = (...args: string[]): Promise<unknown> =>
    "call" in client && typeof client.call === "function"
      ? client.call(args[0] ?? "", ...args.slice(1))
      : (client as { sendCommand(a: string[]): Promise<unknown> }).sendCommand(args);
  // INCR and EXPIRE in one atomic step, so a crash between the two cannot leave a counter without TTL.
  const HIT =
    "local v = redis.call('INCR', KEYS[1]) if v == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end return v";
  return {
    async claim(key, ttlSec) {
      return (await cmd("SET", prefix + key, "1", "EX", String(Math.max(1, Math.ceil(ttlSec))), "NX")) === "OK";
    },
    async hit(key, windowSec) {
      return Number(await cmd("EVAL", HIT, "1", prefix + key, String(Math.max(1, Math.ceil(windowSec)))));
    },
  };
}

export interface SqlStoreOptions {
  /** Runs one statement with positional parameters and resolves the returned rows. */
  query(sql: string, params: unknown[]): Promise<Record<string, unknown>[]>;
  /** "postgres" uses $1 placeholders, "sqlite" uses ?. Both need RETURNING (SQLite >= 3.35). */
  dialect: "postgres" | "sqlite";
  /** Table name; created by `sqlStore.schema`. Default "qgate_store". */
  table?: string;
  now?: () => number;
}

/** Shared store on Postgres or SQLite. Run the SQL from `sqlStoreSchema()` once before use. */
export function sqlStore(opts: SqlStoreOptions): Store {
  const table = opts.table ?? "qgate_store";
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(table)) throw new Error("qgate: invalid sqlStore table name");
  const now = opts.now ?? Date.now;
  const p = (i: number) => (opts.dialect === "postgres" ? `$${i}` : "?");
  return {
    async claim(key, ttlSec) {
      const t = now();
      // An expired row is replaced; a live one makes the insert a no-op (no row returned).
      const rows = await opts.query(
        `INSERT INTO ${table} (k, v, exp) VALUES (${p(1)}, 1, ${p(2)}) ON CONFLICT (k) DO UPDATE SET v = 1, exp = excluded.exp WHERE ${table}.exp <= ${p(3)} RETURNING k`,
        [key, t + ttlSec * 1000, t],
      );
      return rows.length === 1;
    },
    async hit(key, windowSec) {
      const t = now();
      const rows = await opts.query(
        `INSERT INTO ${table} (k, v, exp) VALUES (${p(1)}, 1, ${p(2)}) ON CONFLICT (k) DO UPDATE SET v = CASE WHEN ${table}.exp <= ${p(3)} THEN 1 ELSE ${table}.v + 1 END, exp = CASE WHEN ${table}.exp <= ${p(4)} THEN excluded.exp ELSE ${table}.exp END RETURNING v`,
        [key, t + windowSec * 1000, t, t],
      );
      return Number(rows[0]?.v ?? 1);
    },
  };
}

/** DDL for sqlStore. Expired rows are harmless; delete them now and then with `exp <= now_ms`. */
export function sqlStoreSchema(table = "qgate_store"): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(table)) throw new Error("qgate: invalid sqlStore table name");
  return `CREATE TABLE IF NOT EXISTS ${table} (k TEXT PRIMARY KEY, v BIGINT NOT NULL, exp BIGINT NOT NULL)`;
}
