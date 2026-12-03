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
  createPgAdapter,
  getDb,
  row,
  type DbAdapter,
} from "@/lib/db";
import { createSyncPgClient } from "@/lib/pg-bridge";
import {
  LIMITS,
  checkRateLimit,
  isRateLimited,
} from "@/lib/rate-limit";
import { useTempDb } from "./setup";

const require = createRequire(import.meta.url);
const ROOT = process.cwd();

useTempDb();
// Shared wiring (tests/setup.ts) migrates the temp DB on creation —
// no test file migrates on its own. Assert here that migration 002
// (this change's file) is recorded as applied on the fresh database.
const applied002 = row<{ n: number }>(
  getDb()
    .prepare(`SELECT COUNT(*) AS n FROM schema_migrations WHERE version = ?`)
    .get("002"),
);
if ((applied002?.n ?? 0) !== 1) {
  throw new Error("rate-limit test setup: migration 002 is not recorded as applied");
}

function counterRow(key: string): { count: number; window_start: number } | undefined {
  return row<{ count: number; window_start: number }>(
    getDb()
      .prepare(`SELECT count, window_start FROM rate_limit_counters WHERE key = ?`)
      .get(key),
  );
}

describe("atomic counter — exactness (SQLite)", () => {
  it("limit N allows exactly N, then refuses with Retry-After", () => {
    const key = `exact:${Date.now()}`;
    const first = checkRateLimit(key, 3, 60_000);
    expect(first.allowed).toBe(true);
    expect(first.remaining).toBe(2);
    expect(checkRateLimit(key, 3, 60_000).remaining).toBe(1);
    const last = checkRateLimit(key, 3, 60_000);
    expect(last.allowed).toBe(true);
    expect(last.remaining).toBe(0);
    const denied = checkRateLimit(key, 3, 60_000);
    expect(denied.allowed).toBe(false);
    expect(denied.remaining).toBe(0);
    expect(denied.retryAfterSeconds).toBeGreaterThan(0);
    expect(denied.retryAfterSeconds).toBeLessThanOrEqual(60);
    // The denied attempt does not grow the counter past limit+1… in
    // fact the upsert always increments, so the stored count keeps
    // growing while denied — the DECISION is what must stay denied.
    expect(checkRateLimit(key, 3, 60_000).allowed).toBe(false);
    expect(counterRow(key)?.count).toBeGreaterThanOrEqual(4);
  });

  it("stores one row per key with the window start of the first hit", () => {
    const key = `row:${Date.now()}`;
    const before = Date.now();
    checkRateLimit(key, 10, 60_000);
    checkRateLimit(key, 10, 60_000);
    const stored = counterRow(key);
    expect(stored?.count).toBe(2);
    expect(stored?.window_start).toBeGreaterThanOrEqual(before);
    expect(stored?.window_start).toBeLessThanOrEqual(Date.now());
  });

  it("window rollover: an expired window's hits do not count", () => {
    const key = `roll:${Date.now()}`;
    for (let i = 0; i < 3; i++) {
      expect(checkRateLimit(key, 3, 60_000).allowed).toBe(true);
    }
    expect(checkRateLimit(key, 3, 60_000).allowed).toBe(false);
    // Age the window past its end, as if a minute had passed.
    getDb()
      .prepare(`UPDATE rate_limit_counters SET window_start = ? WHERE key = ?`)
      .run(Date.now() - 120_000, key);
    const fresh = checkRateLimit(key, 3, 60_000);
    expect(fresh.allowed).toBe(true);
    expect(fresh.remaining).toBe(2);
    expect(counterRow(key)?.count).toBe(1);
    expect(checkRateLimit(key, 3, 60_000).allowed).toBe(true);
    expect(checkRateLimit(key, 3, 60_000).allowed).toBe(true);
    expect(checkRateLimit(key, 3, 60_000).allowed).toBe(false);
  });

  it("per-key isolation: one key limited, another unaffected", () => {
    const stamp = Date.now();
    const hot = `hot:${stamp}`;
    const cold = `cold:${stamp}`;
    for (let i = 0; i < 3; i++) {
      expect(checkRateLimit(hot, 3, 60_000).allowed).toBe(true);
    }
    expect(checkRateLimit(hot, 3, 60_000).allowed).toBe(false);
    const firstCold = checkRateLimit(cold, 3, 60_000);
    expect(firstCold.allowed).toBe(true);
    expect(firstCold.remaining).toBe(2);
  });
});

describe("presets (SQLite)", () => {
  it("auth allows 10, refuses the 11th", () => {
    expect(LIMITS.auth.limit).toBe(10);
    expect(LIMITS.auth.windowMs).toBe(60_000);
    const key = `auth:${Date.now()}`;
    for (let i = 0; i < 10; i++) {
      expect(isRateLimited(key, "auth").limited).toBe(false);
    }
    const denied = isRateLimited(key, "auth");
    expect(denied.limited).toBe(true);
    expect(denied.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("authEvent allows 5, refuses the 6th (per-event credential guessing)", () => {
    expect(LIMITS.authEvent.limit).toBe(5);
    expect(LIMITS.authEvent.windowMs).toBe(60_000);
    const key = `authEvent:${Date.now()}`;
    for (let i = 0; i < 5; i++) {
      expect(isRateLimited(key, "authEvent").limited).toBe(false);
    }
    expect(isRateLimited(key, "authEvent").limited).toBe(true);
  });

  it("booking allows 20, checkin 60, import 10, read 120", () => {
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
          isRateLimited(key, preset as keyof typeof LIMITS).limited,
        ).toBe(false);
      }
      expect(isRateLimited(key, preset as keyof typeof LIMITS).limited).toBe(
        true,
      );
    }
  });

  it("fail-closed flags: auth/authEvent/booking/checkin closed, import/read open", () => {
    expect(LIMITS.auth.failClosed).toBe(true);
    expect(LIMITS.authEvent.failClosed).toBe(true);
    expect(LIMITS.booking.failClosed).toBe(true);
    expect(LIMITS.checkin.failClosed).toBe(true);
    expect(LIMITS.import.failClosed).toBe(false);
    expect(LIMITS.read.failClosed).toBe(false);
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
const key = process.argv[2];
const limit = Number(process.argv[3]);
try {
  console.log(checkRateLimit(key, limit, 60_000).allowed ? "ALLOWED" : "DENIED");
} finally {
  closeDb();
}
`,
    );
    const dbPath = path.join(tmpDir, "test.db");
    const env = { ...process.env, DATABASE_PATH: dbPath };
    // Migrate the hammer DB first (same runner, same migrations):
    // under the new db.ts contract an unmigrated database fails
    // getDb(), and the hammer would silently fall back to its
    // per-process memory limiter instead of the shared counter.
    const migrateScript = path.join(tmpDir, "migrate.ts");
    fs.writeFileSync(
      migrateScript,
      `
import { closeDb } from "${path.join(ROOT, "src/lib/db")}";
import { migrateDatabase } from "${path.join(ROOT, "src/lib/migrations")}";
try {
  const report = migrateDatabase();
  const done = [...report.applied, ...report.alreadyApplied];
  if (!done.includes("002")) throw new Error("002 did not apply in hammer DB");
  console.log("MIGRATED");
} finally {
  closeDb();
}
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
  beforeAll(() => {
    const bridge = createSyncPgClient({
      mode: "pgmem",
      pgMemModulePath: require.resolve("pg-mem"),
    });
    __setDbForTests(createPgAdapter(bridge));
    // __setDbForTests auto-applies the pending migrations to a fresh
    // adapter (db.ts) — 000 + 002 + 003 land on pg-mem here too.
  });

  afterAll(() => {
    closeDb();
    __setDbForTests(null);
  });

  it("limit exactness: 5 allowed, 6th refused with Retry-After", () => {
    const key = `pg-exact:${Date.now()}`;
    for (let i = 0; i < 5; i++) {
      expect(checkRateLimit(key, 5, 60_000).allowed).toBe(true);
    }
    const denied = checkRateLimit(key, 5, 60_000);
    expect(denied.allowed).toBe(false);
    expect(denied.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("window rollover: an expired window's hits do not count", () => {
    const key = `pg-roll:${Date.now()}`;
    for (let i = 0; i < 2; i++) {
      expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    }
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(false);
    getDb()
      .prepare(`UPDATE rate_limit_counters SET window_start = ? WHERE key = ?`)
      .run(Date.now() - 120_000, key);
    const fresh = checkRateLimit(key, 2, 60_000);
    expect(fresh.allowed).toBe(true);
    expect(fresh.remaining).toBe(1);
  });

  it("per-key isolation on the pg path", () => {
    const stamp = Date.now();
    const hot = `pg-hot:${stamp}`;
    const cold = `pg-cold:${stamp}`;
    for (let i = 0; i < 2; i++) {
      expect(checkRateLimit(hot, 2, 60_000).allowed).toBe(true);
    }
    expect(checkRateLimit(hot, 2, 60_000).allowed).toBe(false);
    expect(checkRateLimit(cold, 2, 60_000).allowed).toBe(true);
  });

  it("the check-in preset shape still holds on the pg path (60 then 429)", () => {
    // Same shape as the v2.5 live verification (60 then 429), now
    // through the atomic counter instead of the prune→count→insert.
    const key = `checkin:pg-v28:${Date.now()}`;
    for (let i = 0; i < 60; i++) {
      expect(isRateLimited(key, "checkin").limited).toBe(false);
    }
    const denied = isRateLimited(key, "checkin");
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
    exec: (sql: string) => {
      if (fail) throw new Error("simulated DB outage");
      real.exec(sql);
    },
    close: () => {},
  };

  beforeAll(() => {
    real = getDb();
    __setDbForTests(proxy);
    fail = true;
  });

  afterAll(() => {
    fail = false;
    __setDbForTests(null);
  });

  it("auth/booking/checkin refuse with failedClosed when the store is down", () => {
    const stamp = Date.now();
    for (const preset of ["auth", "authEvent", "booking", "checkin"] as const) {
      const result = isRateLimited(`${preset}-outage:${stamp}`, preset);
      expect(result.limited).toBe(true);
      expect(result.failedClosed).toBe(true);
      expect(result.retryAfterSeconds).toBeGreaterThan(0);
    }
  });

  it("read/import fall back to the in-memory limiter when the store is down", () => {
    const stamp = Date.now();
    // First hits are allowed — the public site stays readable.
    expect(isRateLimited(`read-outage:${stamp}`, "read").limited).toBe(false);
    expect(isRateLimited(`read-outage:${stamp}`, "read").failedClosed).toBe(
      false,
    );
    expect(isRateLimited(`import-outage:${stamp}`, "import").limited).toBe(
      false,
    );
    // …and the fallback still enforces its limit per instance.
    const key = `read-mem:${stamp}`;
    for (let i = 0; i < 3; i++) {
      expect(checkRateLimit(key, 3, 60_000).allowed).toBe(true);
    }
    expect(checkRateLimit(key, 3, 60_000).allowed).toBe(false);
    // A different key is unaffected.
    expect(checkRateLimit(`read-mem-other:${stamp}`, 3, 60_000).allowed).toBe(
      true,
    );
  });
});
