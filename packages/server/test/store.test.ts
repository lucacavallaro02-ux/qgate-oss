import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryStore, redisStore, sqlStore, sqlStoreSchema, type Store } from "../src/index.ts";

async function contract(name: string, s: Store, advance: (ms: number) => Promise<void>) {
  const k = `t${Date.now()}${Math.random()}`;
  const claims = await Promise.all([s.claim(`${k}c`, 2), s.claim(`${k}c`, 2), s.claim(`${k}c`, 2)]);
  assert.equal(claims.filter(Boolean).length, 1, `${name}: claim is first-writer-wins`);
  assert.equal(await s.hit(`${k}h`, 2), 1);
  assert.equal(await s.hit(`${k}h`, 2), 2);
  await advance(2100);
  assert.equal(await s.claim(`${k}c`, 2), true, `${name}: an expired claim can be taken again`);
  assert.equal(await s.hit(`${k}h`, 2), 1, `${name}: the counter window resets`);
}

test("memoryStore", async () => {
  let t = 0;
  const s = memoryStore({ now: () => t });
  await contract("memory", s, async (ms) => {
    t += ms;
  });
});

test("memoryStore: counters can never evict a live claim (S1); a full claim map fails closed", async () => {
  let t = 0;
  const s = memoryStore({ maxClaims: 3, maxCounters: 3, now: () => t });
  assert.equal(await s.claim("used", 60), true);
  for (let i = 0; i < 10_000; i++) await s.hit(`ip${i}`, 60); // attacker floods counters
  assert.equal(await s.claim("used", 60), false, "the used response stays used");
  assert.equal(await s.claim("b", 60), true);
  assert.equal(await s.claim("c", 60), true);
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(await s.claim("d", 60), false, "full: fail closed, never evict");
  } finally {
    console.warn = warn;
  }
  t += 61_000;
  assert.equal(await s.claim("d", 60), true, "after expiry there is room again");
});

test("redisStore (ioredis and node-redis shapes)", async (tt) => {
  const url = process.env.QGATE_TEST_REDIS_URL;
  if (!url) return tt.skip("QGATE_TEST_REDIS_URL not set");
  const { Redis } = await import("ioredis");
  const io = new Redis(url);
  try {
    await contract("ioredis", redisStore(io), (ms) => new Promise((r) => setTimeout(r, ms)));
    const nodeRedisShape = { sendCommand: (args: string[]) => io.call(args[0] ?? "", ...args.slice(1)) };
    await contract(
      "node-redis",
      redisStore(nodeRedisShape, { prefix: "qg2:" }),
      (ms) => new Promise((r) => setTimeout(r, ms)),
    );
  } finally {
    await io.quit();
  }
});

test("sqlStore on SQLite (node:sqlite)", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(":memory:");
  db.exec(sqlStoreSchema());
  let t = 1_000_000;
  const s = sqlStore({
    dialect: "sqlite",
    now: () => t,
    query: async (sql, params) => db.prepare(sql).all(...(params as (string | number)[])) as Record<string, unknown>[],
  });
  await contract("sqlite", s, async (ms) => {
    t += ms;
  });
  assert.throws(() => sqlStore({ dialect: "sqlite", table: "x; drop table y", query: async () => [] }));
});

test("sqlStore on Postgres", async (tt) => {
  const url = process.env.QGATE_TEST_DATABASE_URL;
  if (!url) return tt.skip("QGATE_TEST_DATABASE_URL not set");
  const { default: pg } = await import("pg");
  const pool = new pg.Pool({ connectionString: url });
  try {
    await pool.query(sqlStoreSchema("qgate_store_test"));
    let t = Date.now();
    const s = sqlStore({
      dialect: "postgres",
      table: "qgate_store_test",
      now: () => t,
      query: async (sql, p) => (await pool.query(sql, p)).rows,
    });
    await contract("postgres", s, async (ms) => {
      t += ms;
    });
  } finally {
    await pool.end();
  }
});
