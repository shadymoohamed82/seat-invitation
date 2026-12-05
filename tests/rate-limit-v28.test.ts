/**
 * Rate limiting — atomic counters (v2.8, backend wave Phase 1, proposal 3 option A).
 *
 * Proves, on BOTH stores (SQLite file + pg-mem):
 * - limit exactness (limit N → N allowed, N+1 refused, with Retry-After),
 * - window rollover (an expired window's hits do not count),
 * - per-key isolation (one key limited, another unaffected),
 * - the presets' limits (auth 10, authEvent 5, booking 20, checkin 60, import 10, read 120).
 * Plus, on the SQLite store only (see note below):
 * - multi-PROCESS exactness at the boundary: 20 separate processes
 *   hammer one key with limit 10 → exactly 10 admitted. In one Node
 *   process, synchronous DatabaseSync calls cannot interleave, so an
 *   in-process test would be trivially safe — separate processes are
 *   separate SQLite connections, the way real parallel HTTP requests
 *   arrive (same pattern as scripts/concurrency-test.ts).
 * Plus fail-closed / fail-open behaviour under a simulated DB outage
 * (an adapter whose every call throws):
 * - auth/booking/checkin refuse (429, failedClosed) when the store is down,
 * - read/import fall back to the per-instance in-memory limiter.
 *
 * What pg-mem CANNOT prove (same honesty as postgres.test.ts): true
 * multi-connection concurrency — pg-mem is a single in-memory
 * database per process, so no second process can share it. The
 * multi-process proof is therefore SQLite-only; the pg path proves
 * the same single statement (identical SQL, `?` → `$n`) is exact
 * sequentially, and the live probe (see the report) proves it
 * against real Neon.
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  __setDbForTests,
  closeDb,
  getDb,
  row,
  type DbAdapter,
} from "@/lib/db";
import { createPgMemAdapter } from "./pgmem";
import {
  LIMITS,
  checkRateLimit,
  isRateLimited,
} from "@/lib/rate-limit";
import { useTempDb } from "./setup";

const require = createRequire(import.meta.url);
const ROOT = process.cwd();

await useTempDb();
// Shared wiring (tests/setup.ts) migrates the temp DB on creation —
// no test file migrates on its own. Assert here that migration 002
// (this change's file) is recorded as applied on the fresh database.
const applied002 = row<{ n: number }>(
  await (await getDb()).prepare(`SELECT COUNT(*) AS n FROM schema_migrations WHERE version = ?`)
    .get("002"),
);
if ((applied002?.n ?? 0) !== 1) {
  throw new Error("rate-limit test setup: migration 002 is not recorded as applied");
}

async function counterRow(key: string): Promise<{ count: number; window_start: number } | undefined> {
  return row<{ count: number; window_start: number }>(
    await (await getDb()).prepare(`SELECT count, window_start FROM rate_limit_counters WHERE key = ?`)
      .get(key),
  );
}

describe("atomic counter — exactness (SQLite)", () => {
  it("limit N allows exactly N, then refuses with Retry-After", async () => {
    const key = `exact:${Date.now()}`;
    const first = await checkRateLimit(key, 3, 60_000);
    expect(first.allowed).toBe(true);
    expect(first.remaining).toBe(2);
    expect((await checkRateLimit(key, 3, 60_000)).remaining).toBe(1);
    const last = await checkRateLimit(key, 3, 60_000);
    expect(last.allowed).toBe(true);
    expect(last.remaining).toBe(0);
    const denied = await checkRateLimit(key, 3, 60_000);
    expect(denied.allowed).toBe(false);
    expect(denied.remaining).toBe(0);
    expect(denied.retryAfterSeconds).toBeGreaterThan(0);
    expect(denied.retryAfterSeconds).toBeLessThanOrEqual(60);
    // The denied attempt does not grow the counter past limit+1… in
    // fact the upsert always increments, so the stored count keeps
    // growing while denied — the DECISION is what must stay denied.
    expect((await checkRateLimit(key, 3, 60_000)).allowed).toBe(false);
    expect((await counterRow(key))?.count).toBeGreaterThanOrEqual(4);
  });

  it("stores one row per key with the window start of the first hit", async () => {
    const key = `row:${Date.now()}`;
    const before = Date.now();
    await checkRateLimit(key, 10, 60_000);
    await checkRateLimit(key, 10, 60_000);
    const stored = await counterRow(key);
    expect(stored?.count).toBe(2);
    expect(stored?.window_start).toBeGreaterThanOrEqual(before);
    expect(stored?.window_start).toBeLessThanOrEqual(Date.now());
  });

  it("window rollover: an expired window's hits do not count", async () => {
    const key = `roll:${Date.now()}`;
    for (let i = 0; i < 3; i++) {
      expect((await checkRateLimit(key, 3, 60_000)).allowed).toBe(true);
    }
    expect((await checkRateLimit(key, 3, 60_000)).allowed).toBe(false);
    // Age the window past its end, as if a minute had passed.
    await (await getDb()).prepare(`UPDATE rate_limit_counters SET window_start = ? WHERE key = ?`)
      .run(Date.now() - 120_000, key);
    const fresh = await checkRateLimit(key, 3, 60_000);
    expect(fresh.allowed).toBe(true);
    expect(fresh.remaining).toBe(2);
    expect((await counterRow(key))?.count).toBe(1);
    expect((await checkRateLimit(key, 3, 60_000)).allowed).toBe(true);
    expect((await checkRateLimit(key, 3, 60_000)).allowed).toBe(true);
    expect((await checkRateLimit(key, 3, 60_000)).allowed).toBe(false);
  });

  it("per-key isolation: one key limited, another unaffected", async () => {
    const stamp = Date.now();
    const hot = `hot:${stamp}`;
    const cold = `cold:${stamp}`;
    for (let i = 0; i < 3; i++) {
      expect((await checkRateLimit(hot, 3, 60_000)).allowed).toBe(true);
    }
    expect((await checkRateLimit(hot, 3, 60_000)).allowed).toBe(false);
    const firstCold = await checkRateLimit(cold, 3, 60_000);
    expect(firstCold.allowed).toBe(true);
    expect(firstCold.remaining).toBe(2);
  });
});

describe("presets (SQLite)", () => {
  it("auth allows 10, refuses the 11th", async () => {
    expect(LIMITS.auth.limit).toBe(10);
    expect(LIMITS.auth.windowMs).toBe(60_000);
    const key = `auth:${Date.now()}`;
    for (let i = 0; i < 10; i++) {
      expect((await isRateLimited(key, "auth")).limited).toBe(false);
    }
    const denied = await isRateLimited(key, "auth");
    expect(denied.limited).toBe(true);
    expect(denied.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("authEvent allows 5, refuses the 6th (per-event credential guessing)", async () => {
    expect(LIMITS.authEvent.limit).toBe(5);
    expect(LIMITS.authEvent.windowMs).toBe(60_000);
    const key = `authEvent:${Date.now()}`;
    for (let i = 0; i < 5; i++) {
      expect((await isRateLimited(key, "authEvent")).limited).toBe(false);
    }
    expect((await isRateLimited(key, "authEvent")).limited).toBe(true);
  });

  it("booking allows 20, checkin 60, import 10, read 120", async () => {
    expect(LIMITS.booking.limit).toBe(20);
    expect(LIMITS.checkin.limit).toBe(60);
    expect(LIMITS.import.limit).toBe(10);
    expect(LIMITS.read.limit).toBe(120);
    const stamp = Date.now();
    const cases: Array<[string, number]> = [
      ["booking", 20],
      ["checkin", 60],
      ["import", 10],
      ["read", 120],
    ] as const;
    for (const [preset, limit] of cases) {
      const key = `${preset}:${stamp}`;
      for (let i = 0; i < limit; i++) {
        expect(
          (await isRateLimited(key, preset as keyof typeof LIMITS)).limited,
        ).toBe(false);
      }
      expect((await isRateLimited(key, preset as keyof typeof LIMITS)).limited).toBe(
        true,
      );
    }
  });

  it("fail-closed flags: auth/authEvent/booking/checkin closed, import/read open", async () => {
    expect(LIMITS.auth.failClosed).toBe(true);
    expect(LIMITS.authEvent.failClosed).toBe(true);
    expect(LIMITS.booking.failClosed).toBe(true);
    expect(LIMITS.checkin.failClosed).toBe(true);
    expect(LIMITS.import.failClosed).toBe(false);
    expect(LIMITS.read.failClosed).toBe(false);
  });
});

describe("X2 — read preset is memory-first, everything else stays DB-backed", () => {
  // The observable difference between the two stores: a shared-store
  // check leaves a row in `rate_limit_counters`; a memory-first check
  // never touches the table. These tests assert exactly that, per
  // preset — so a future change that moves another preset (or
  // un-moves `read`) fails loudly here instead of silently
  // re-serialising polls onto the booking writer's queue.
  let seq = 0;
  const uniq = (tag: string) => `${tag}:x2:${Date.now()}:${seq++}`;

  it("read leaves NO counter row, even after 121 calls (120 allowed, 121st denied)", async () => {
    const key = uniq("read");
    for (let i = 0; i < 120; i++) {
      expect((await isRateLimited(key, "read")).limited).toBe(false);
    }
    const denied = await isRateLimited(key, "read");
    expect(denied.limited).toBe(true);
    expect(denied.retryAfterSeconds).toBeGreaterThan(0);
    expect(denied.failedClosed).toBe(false);
    // Same limit as before (120/min) — but enforced in memory:
    // no row was ever written to the shared store.
    expect(await counterRow(key)).toBeUndefined();
  });

  it("every other preset still writes a counter row (DB-backed)", async () => {
    const presets = [
      "booking",
      "checkin",
      "auth",
      "authEvent",
      "doorPin",
      "resendEvent",
      "import",
    ] as const;
    for (const preset of presets) {
      const key = uniq(preset);
      const result = await isRateLimited(key, preset);
      expect(result.limited).toBe(false);
      const stored = await counterRow(key);
      expect(stored?.count).toBe(1);
    }
  });

  it("read keying is unchanged — per-key isolation in memory, incl. account keys", async () => {
    const stamp = Date.now();
    const hot = `read:version:ev-${stamp}:192.0.2.1:`;
    const cold = `read:version:ev-${stamp}:192.0.2.2:`;
    for (let i = 0; i < 120; i++) {
      expect((await isRateLimited(hot, "read")).limited).toBe(false);
    }
    expect((await isRateLimited(hot, "read")).limited).toBe(true);
    // A different identity is a different bucket; an account-keyed
    // bucket (X4 shape) is a different bucket too.
    expect((await isRateLimited(cold, "read")).limited).toBe(false);
    const accountKey = `read:version:ev-${stamp}:account:42`;
    expect((await isRateLimited(accountKey, "read")).limited).toBe(false);
    expect(await counterRow(hot)).toBeUndefined();
    expect(await counterRow(cold)).toBeUndefined();
    expect(await counterRow(accountKey)).toBeUndefined();
  });

  it("the raw checkRateLimit path stays DB-backed (only the read preset is memory-first)", async () => {
    const key = uniq("raw");
    expect((await checkRateLimit(key, 3, 60_000)).allowed).toBe(true);
    expect((await counterRow(key))?.count).toBe(1);
  });
});

describe("multi-process exactness at the boundary (SQLite)", () => {
  it("20 processes hammering one key with limit 10 admit exactly 10", async () => {
    const key = `mp:${Date.now()}`;
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "seat-ratelimit-"));
    const hammer = path.join(tmpDir, "hammer.ts");
    fs.writeFileSync(
      hammer,
      `
import { closeDb } from "${path.join(ROOT, "src/lib/db")}";
import { checkRateLimit } from "${path.join(ROOT, "src/lib/rate-limit")}";
async function main() {
  const key = process.argv[2];
  const limit = Number(process.argv[3]);
  try {
    console.log((await checkRateLimit(key, limit, 60_000)).allowed ? "ALLOWED" : "DENIED");
  } finally {
    await closeDb();
  }
}
main();
`,
    );
    const dbPath = path.join(tmpDir, "test.db");
    const env = { ...process.env, DATABASE_PATH: dbPath };
    // Migrate the hammer DB first (same runner, same migrations):
    // under the new db.ts contract an unmigrated database fails
    // await getDb(), and the hammer would silently fall back to its
    // per-process memory limiter instead of the shared counter.
    const migrateScript = path.join(tmpDir, "migrate.ts");
    fs.writeFileSync(
      migrateScript,
      `
import { closeDb } from "${path.join(ROOT, "src/lib/db")}";
import { migrateDatabase } from "${path.join(ROOT, "src/lib/migrations")}";
async function main() {
  try {
    const report = await migrateDatabase();
    const done = [...report.applied, ...report.alreadyApplied];
    if (!done.includes("002")) throw new Error("002 did not apply in hammer DB");
    console.log("MIGRATED");
  } finally {
    await closeDb();
  }
}
main();
`,
    );
    const { execFileSync } = await import("node:child_process");
    expect(
      execFileSync("npx", ["tsx", migrateScript], { env, encoding: "utf8" }).trim(),
    ).toBe("MIGRATED");
    const runOne = (attemptKey: string): Promise<string> =>
      new Promise((resolvePromise, rejectPromise) => {
        const child = spawn("npx", ["tsx", hammer, attemptKey, "10"], {
          env,
          cwd: ROOT,
        });
        let out = "";
        let err = "";
        child.stdout.on("data", (d) => (out += d));
        child.stderr.on("data", (d) => (err += d));
        child.on("error", rejectPromise);
        child.on("close", (code) => {
          if (code !== 0) {
            rejectPromise(new Error(`hammer exited ${code}: ${err}`));
          } else {
            resolvePromise(out.trim());
          }
        });
      });
    // Warm-up: one sequential hammer run warms the first connection,
    // so the 20 parallel runs only race the upsert itself.
    expect(await runOne(`${key}-warmup`)).toBe("ALLOWED");
    const results = await Promise.all(
      Array.from({ length: 20 }, () => runOne(key)),
    );
    const allowed = results.filter((r) => r === "ALLOWED").length;
    const denied = results.filter((r) => r === "DENIED").length;
    expect(results).toHaveLength(20);
    expect(denied).toBe(10);
    // EXACTLY the limit — not limit+2, which the old three-statement
    // check could admit in a race.
    expect(allowed).toBe(10);
    // The stored counter agrees: one row for the key, count 20 (every
    // attempt increments; the DECISION is what stops at the limit).
    // Read the hammer DB file directly — it is a different file from
    // this test file's temp DB.
    const { DatabaseSync } = await import("node:sqlite");
    const hammerDb = new DatabaseSync(dbPath, { readOnly: true });
    try {
      const stored = hammerDb
        .prepare(`SELECT count FROM rate_limit_counters WHERE key = ?`)
        .get(key) as { count: number } | undefined;
      expect(stored?.count).toBe(20);
    } finally {
      hammerDb.close();
    }
  }, 60_000);
});

describe("atomic counter on the Postgres path (pg-mem)", () => {
  beforeAll(async () => {
    await __setDbForTests(await createPgMemAdapter());
    // __setDbForTests auto-applies the pending migrations to a fresh
    // adapter (db.ts) — 000 + 002 + 003 land on pg-mem here too.
  });

  afterAll(async () => {
    await closeDb();
    await __setDbForTests(null);
  });

  it("limit exactness: 5 allowed, 6th refused with Retry-After", async () => {
    const key = `pg-exact:${Date.now()}`;
    for (let i = 0; i < 5; i++) {
      expect((await checkRateLimit(key, 5, 60_000)).allowed).toBe(true);
    }
    const denied = await checkRateLimit(key, 5, 60_000);
    expect(denied.allowed).toBe(false);
    expect(denied.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("window rollover: an expired window's hits do not count", async () => {
    const key = `pg-roll:${Date.now()}`;
    for (let i = 0; i < 2; i++) {
      expect((await checkRateLimit(key, 2, 60_000)).allowed).toBe(true);
    }
    expect((await checkRateLimit(key, 2, 60_000)).allowed).toBe(false);
    await (await getDb()).prepare(`UPDATE rate_limit_counters SET window_start = ? WHERE key = ?`)
      .run(Date.now() - 120_000, key);
    const fresh = await checkRateLimit(key, 2, 60_000);
    expect(fresh.allowed).toBe(true);
    expect(fresh.remaining).toBe(1);
  });

  it("per-key isolation on the pg path", async () => {
    const stamp = Date.now();
    const hot = `pg-hot:${stamp}`;
    const cold = `pg-cold:${stamp}`;
    for (let i = 0; i < 2; i++) {
      expect((await checkRateLimit(hot, 2, 60_000)).allowed).toBe(true);
    }
    expect((await checkRateLimit(hot, 2, 60_000)).allowed).toBe(false);
    expect((await checkRateLimit(cold, 2, 60_000)).allowed).toBe(true);
  });

  it("the check-in preset shape still holds on the pg path (60 then 429)", async () => {
    // Same shape as the v2.5 live verification (60 then 429), now
    // through the atomic counter instead of the prune→count→insert.
    const key = `checkin:pg-v28:${Date.now()}`;
    for (let i = 0; i < 60; i++) {
      expect((await isRateLimited(key, "checkin")).limited).toBe(false);
    }
    const denied = await isRateLimited(key, "checkin");
    expect(denied.limited).toBe(true);
    expect(denied.retryAfterSeconds).toBeGreaterThan(0);
  });
});

describe("DB outage — fail-closed vs fail-open", () => {
  // A delegating adapter that forwards to the real (migrated) adapter
  // until `fail` flips. __setDbForTests auto-applies the pending
  // migrations to a fresh adapter, so a fully-throwing adapter would
  // break setup itself — flipping the flag after injection simulates
  // the store dying mid-flight instead.
  let fail = false;
  let real: DbAdapter;
  const proxy: DbAdapter = {
    kind: "sqlite",
    prepare: (sql: string) => {
      if (fail) throw new Error("simulated DB outage");
      return real.prepare(sql);
    },
    exec: async (sql: string) => {
      if (fail) throw new Error("simulated DB outage");
      await real.exec(sql);
    },
    close: async () => {},
  };

  beforeAll(async () => {
    real = await getDb();
    await __setDbForTests(proxy);
    fail = true;
  });

  afterAll(async () => {
    fail = false;
    await __setDbForTests(null);
  });

  it("auth/booking/checkin refuse with failedClosed when the store is down", async () => {
    const stamp = Date.now();
    for (const preset of ["auth", "authEvent", "booking", "checkin"] as const) {
      const result = await isRateLimited(`${preset}-outage:${stamp}`, preset);
      expect(result.limited).toBe(true);
      expect(result.failedClosed).toBe(true);
      expect(result.retryAfterSeconds).toBeGreaterThan(0);
    }
  });

  it("read/import fall back to the in-memory limiter when the store is down", async () => {
    const stamp = Date.now();
    // First hits are allowed — the public site stays readable.
    expect((await isRateLimited(`read-outage:${stamp}`, "read")).limited).toBe(false);
    expect((await isRateLimited(`read-outage:${stamp}`, "read")).failedClosed).toBe(
      false,
    );
    expect((await isRateLimited(`import-outage:${stamp}`, "import")).limited).toBe(
      false,
    );
    // …and the fallback still enforces its limit per instance.
    const key = `read-mem:${stamp}`;
    for (let i = 0; i < 3; i++) {
      expect((await checkRateLimit(key, 3, 60_000)).allowed).toBe(true);
    }
    expect((await checkRateLimit(key, 3, 60_000)).allowed).toBe(false);
    // A different key is unaffected.
    expect((await checkRateLimit(`read-mem-other:${stamp}`, 3, 60_000)).allowed).toBe(
      true,
    );
  });
});
