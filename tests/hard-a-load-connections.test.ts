/**
 * Hardening slice A — load/connections.
 *
 * Pins the fixes, not the prose:
 * 1. ONE pool config (budget + verified TLS + timeouts + idle-error
 *    listener) and ONE shared pool for app + Better Auth — the old
 *    auth pool was bare (no TLS object, wait-forever timeout, no
 *    error listener) and doubled the per-instance budget to 4.
 * 2. Neon endpoint classification (pooled vs direct) for the
 *    startup warning — hostname shape only, never the credential.
 * 3. Poll scheduling: no overlapping ticks, jitter, exponential
 *    failure backoff capped at 30 s, healthy cadence stays 3 s.
 * 4. Load scripts refuse non-loopback targets in code.
 * 5. Hot-path statement counts: dashboard version poll = 1
 *    statement (was getEvent SELECT * + fingerprint = 2); door
 *    still-outside = 2 statements (was 5 sequential), same numbers.
 */
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  PG_POOL_BUDGET,
  __setDbForTests,
  classifyPgEndpoint,
  closeDb,
  createPgPool,
  type DbAdapter,
} from "@/lib/db";
import {
  forgetSharedPgPool,
  getSharedPgPool,
  takeSharedPgPool,
} from "@/lib/pg-pool";
import { nextPollDelayMs, startPoller } from "@/lib/shared/poll-schedule";
import { assertLoopbackLoadTarget } from "../scripts/load-target-guard";
import { createPgMemAdapter } from "./pgmem";
import { ensureVenues } from "@/features/seating";
import { createEvent, eventVersion, eventVersionIfExists } from "@/features/events";
import { registerGeneralGuest, saveGuests } from "@/features/guests";
import { stillOutside } from "@/features/checkin";

describe("slice A — one guarded pool config", () => {
  it("createPgPool carries the budget, verified TLS and an error listener", async () => {
    const pool = createPgPool(
      "postgresql://user:pass@ep-x-pooler.us-east-2.aws.neon.tech/db?sslmode=require",
    );
    try {
      const opts = pool.options as unknown as Record<string, unknown>;
      expect(opts.max).toBe(PG_POOL_BUDGET.max);
      expect(opts.max).toBe(2);
      expect(opts.idleTimeoutMillis).toBe(30_000);
      // Never the pg default 0 (wait forever) — a saturated pool
      // must fail bounded, not pile requests up in the instance.
      expect(opts.connectionTimeoutMillis).toBe(10_000);
      expect(opts.query_timeout).toBe(120_000);
      expect(opts.keepAlive).toBe(true);
      expect(opts.ssl).toEqual({ rejectUnauthorized: true });
      // sslmode stripped: TLS configured in exactly one place.
      expect(String(opts.connectionString)).not.toContain("sslmode");
      // An idle client error must never kill the process.
      expect(pool.listenerCount("error")).toBe(1);
    } finally {
      await pool.end();
    }
  });

  it("the shared pool is one pool per connection string, replaced on change", async () => {
    const a1 = getSharedPgPool("postgresql://u:p@127.0.0.1:1/a");
    const a2 = getSharedPgPool("postgresql://u:p@127.0.0.1:1/a");
    expect(a2).toBe(a1);
    const b = getSharedPgPool("postgresql://u:p@127.0.0.1:1/b");
    expect(b).not.toBe(a1);
    expect(takeSharedPgPool()).toBe(b);
    expect(takeSharedPgPool()).toBeNull();
    forgetSharedPgPool();
    await b.end().catch(() => undefined);
  });

  it("no bare pg.Pool construction survives outside src/lib/pg-pool.ts", () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry.name) && full !== "src/lib/pg-pool.ts") {
          const text = fs.readFileSync(full, "utf8");
          // Strip comments so the historical note in auth.ts (which
          // quotes the old bare pool) is not a false offender.
          const code = text
            .replace(/\/\*[\s\S]*?\*\//g, "")
            .replace(/^\s*\/\/.*$/gm, "");
          if (/new\s+(pg\.)?Pool\s*\(/.test(code)) offenders.push(full);
        }
      }
    };
    walk("src");
    expect(offenders).toEqual([]);
  });

  it("classifies Neon pooled vs direct endpoints by hostname shape", () => {
    expect(
      classifyPgEndpoint("postgresql://u:p@ep-cool-123-pooler.us-east-2.aws.neon.tech/db"),
    ).toBe("neon-pooled");
    expect(
      classifyPgEndpoint("postgresql://u:p@ep-cool-123.us-east-2.aws.neon.tech/db"),
    ).toBe("neon-direct");
    expect(classifyPgEndpoint("postgresql://u:p@localhost:5432/db")).toBe("other");
    expect(classifyPgEndpoint("not a url")).toBe("invalid");
  });
});

describe("slice A — poll scheduling", () => {
  it("healthy cadence stays 3 s (±15% jitter), failures back off to a 30 s cap", () => {
    const mid = () => 0.5; // jitter factor exactly 1
    expect(nextPollDelayMs(3000, 0, 30_000, mid)).toBe(3000);
    expect(nextPollDelayMs(3000, 1, 30_000, mid)).toBe(6000);
    expect(nextPollDelayMs(3000, 2, 30_000, mid)).toBe(12_000);
    expect(nextPollDelayMs(3000, 3, 30_000, mid)).toBe(24_000);
    expect(nextPollDelayMs(3000, 4, 30_000, mid)).toBe(30_000);
    expect(nextPollDelayMs(3000, 20, 30_000, mid)).toBe(30_000);
    expect(nextPollDelayMs(3000, 0, 30_000, () => 0)).toBe(2550);
    expect(nextPollDelayMs(3000, 0, 30_000, () => 1)).toBe(3450);
  });

  it("ticks never overlap and failure stretches the next delay", async () => {
    vi.useFakeTimers();
    try {
      let calls = 0;
      let release: (() => void) | null = null;
      const poller = startPoller(
        () => {
          calls++;
          if (calls === 1) {
            return new Promise<boolean>((resolve) => {
              release = () => resolve(false);
            });
          }
          return Promise.resolve(true);
        },
        { baseMs: 3000, random: () => 0.5 },
      );
      await vi.advanceTimersByTimeAsync(3000);
      expect(calls).toBe(1);
      // Tick still in flight well past the next interval: the old
      // setInterval would have stacked more polls by now.
      await vi.advanceTimersByTimeAsync(20_000);
      expect(calls).toBe(1);
      release!();
      await vi.advanceTimersByTimeAsync(0);
      // One failure → next delay doubled to 6 s.
      await vi.advanceTimersByTimeAsync(5999);
      expect(calls).toBe(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(calls).toBe(2);
      poller.stop();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(calls).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("slice A — load scripts refuse non-loopback targets", () => {
  it("allows loopback, refuses everything else", () => {
    for (const ok of [
      "http://localhost:3000",
      "http://127.0.0.1:3000",
      "http://[::1]:3000",
    ]) {
      expect(() => assertLoopbackLoadTarget(ok)).not.toThrow();
    }
    for (const bad of [
      "https://seat-invitation.vercel.app",
      "http://192.168.1.10:3000",
      "http://localhost.evil.example:3000",
      "not-a-url",
    ]) {
      expect(() => assertLoopbackLoadTarget(bad)).toThrow();
    }
  });
});

describe("slice A — hot-path statement counts (pg dialect)", () => {
  let eventId: string;
  let counting: { adapter: DbAdapter; count: () => number; reset: () => void };

  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    const inner = await createPgMemAdapter();
    await __setDbForTests(inner);
    await ensureVenues();
    const event = await createEvent({
      name: "Slice A counts",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      linkMode: "general",
      generalOpen: true,
      pickMode: "approval", // subject is the pending walk-in
    });
    eventId = event.id;
    await saveGuests(eventId, [
      { name: "Approved A", partySize: 2 },
      { name: "Approved B", partySize: 3 },
    ]);
    await registerGeneralGuest(eventId, "Pending Walk In");

    // Counting wrapper: every executed statement increments.
    // (stillOutside / fingerprint use getDb() only — no
    // transaction — so the wrapper needs no beginTx delegation.)
    let n = 0;
    const adapter: DbAdapter = {
      kind: inner.kind,
      prepare(sql: string) {
        const stmt = inner.prepare(sql);
        return {
          run: async (...p: unknown[]) => { n++; return stmt.run(...p); },
          get: async (...p: unknown[]) => { n++; return stmt.get(...p); },
          all: async (...p: unknown[]) => { n++; return stmt.all(...p); },
        };
      },
      exec: async (sql: string) => { n++; return inner.exec(sql); },
      close: () => inner.close(),
    };
    counting = { adapter, count: () => n, reset: () => { n = 0; } };
    await __setDbForTests(adapter);
    // Warm the migrated-check probe (2 statements, once per
    // adapter) so counts below are the hot path alone.
    await eventVersionIfExists(eventId);
    counting.reset();
  });

  afterAll(async () => {
    await closeDb();
  });

  it("dashboard version poll: 1 statement, same version, null when missing", async () => {
    counting.reset();
    const version = await eventVersionIfExists(eventId);
    expect(counting.count()).toBe(1);
    expect(version).toBe(await eventVersion(eventId));
    counting.reset();
    expect(await eventVersionIfExists("no-such-event")).toBeNull();
    expect(counting.count()).toBe(1);
  });

  it("door still-outside: 2 statements, same lists and sums", async () => {
    counting.reset();
    const result = await stillOutside(eventId);
    expect(counting.count()).toBe(2);
    expect(result.stillOutside.map((g) => g.guestName).sort()).toEqual([
      "Approved A",
      "Approved B",
    ]);
    expect(result.pendingApproval.map((g) => g.guestName)).toEqual([
      "Pending Walk In",
    ]);
    expect(result.expected).toBe(5);
    expect(result.arrived).toBe(0);
    expect(result.arrivedRecent).toBe(0);
  });
});
