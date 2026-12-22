/**
 * Engineering Maturity slice B — polling bottlenecks, pool,
 * realistic load guards, PG drill guard.
 *
 * Pins:
 * 1. Invite version poll = ONE statement (was guest-by-token
 *    SELECT * + fingerprint = 2), same version/status values.
 * 2. Read-only load preview may target a Vercel PREVIEW only with
 *    an exact-hostname confirmation; production is refused even
 *    with confirmation. Mutating load stays loopback-only.
 * 3. Scratch-PG guard for the PG load/drill scripts: loopback +
 *    scratch-named database only, never a remote/live database.
 * 4. Pool: allowExitOnIdle (scripts/serverless don't hang on idle
 *    clients) + a stats snapshot for load measurement.
 * 5. Door outbox sync rides startPoller (no bare setInterval):
 *    no overlap, jitter, failure backoff, hidden-tab skip.
 * 6. stillOutside selects named columns, not g.* (token/entry
 *    code/phone/answers never cross DB->app on the 3 s poll).
 */
import fs from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  __setDbForTests,
  closeDb,
  createPgPool,
  type DbAdapter,
} from "@/lib/db";
import { poolStats } from "@/lib/pg-pool";
import { createPgMemAdapter } from "./pgmem";
import { ensureVenues } from "@/features/seating";
import {
  createEvent,
  eventVersionWithRequests,
  inviteVersionByToken,
} from "@/features/events";
import { saveGuests } from "@/features/guests";
import { stillOutside } from "@/features/checkin";
import {
  assertLoopbackLoadTarget,
  assertPreviewOrLoopbackTarget,
} from "../scripts/load-target-guard";
import { assertScratchPgUrl } from "../scripts/scratch-pg-guard";
import { planPollerOffsets, pollNightVerdict } from "../scripts/load-poll-night";

describe("maturity B — invite version poll is one statement", () => {
  let eventId: string;
  let token: string;
  let counting: { count: () => number; reset: () => void };

  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    const inner = await createPgMemAdapter();
    await __setDbForTests(inner);
    await ensureVenues();
    const event = await createEvent({
      name: "Maturity B counts",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      linkMode: "general",
      generalOpen: true,
    });
    eventId = event.id;
    const guests = await saveGuests(eventId, [
      { name: "Poll Guest", partySize: 2 },
    ]);
    token = guests[0].token as string;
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
    counting = { count: () => n, reset: () => { n = 0; } };
    await __setDbForTests(adapter);
    await inviteVersionByToken(token); // warm migrated probe
    counting.reset();
  });

  afterAll(async () => {
    await closeDb();
  });

  it("one statement, same fingerprint + guest status as the old pair", async () => {
    counting.reset();
    const fp = await inviteVersionByToken(token);
    expect(counting.count()).toBe(1);
    expect(fp).not.toBeNull();
    const pair = await eventVersionWithRequests(eventId);
    expect(fp?.version).toBe(pair.version);
    expect(fp?.requestsVersion).toBe(pair.requestsVersion);
    expect(fp?.eventId).toBe(eventId);
    expect(fp?.guestStatus).toBe("INVITED");
  });

  it("unknown token is null in one statement (tombstone path stays rare)", async () => {
    counting.reset();
    expect(await inviteVersionByToken("no-such-token")).toBeNull();
    expect(counting.count()).toBe(1);
  });

  it("stillOutside returns the same shape from named columns", async () => {
    const result = await stillOutside(eventId);
    expect(result.stillOutside).toHaveLength(1);
    expect(result.stillOutside[0]).toMatchObject({
      guestName: "Poll Guest",
      partySize: 2,
      status: "INVITED",
      isSample: false,
      vip: false,
    });
    expect(result.expected).toBe(2);
    const src = fs.readFileSync("src/features/checkin/still-outside.ts", "utf8");
    expect(src).not.toContain("SELECT g.*");
  });
});

describe("maturity B — preview guard (read-only) vs loopback (mutating)", () => {
  const preview = "https://seat-invitation-git-load-shady.vercel.app";
  it("loopback always runs; preview needs exact-hostname confirmation", () => {
    expect(() => assertPreviewOrLoopbackTarget("http://localhost:3000", {})).not.toThrow();
    expect(() => assertPreviewOrLoopbackTarget(preview, {})).toThrow();
    expect(() =>
      assertPreviewOrLoopbackTarget(preview, {
        LOAD_PREVIEW_CONFIRM: "seat-invitation-git-load-shady.vercel.app",
      }),
    ).not.toThrow();
    expect(() =>
      assertPreviewOrLoopbackTarget(preview, { LOAD_PREVIEW_CONFIRM: "other.vercel.app" }),
    ).toThrow();
  });

  it("production and lookalikes are refused even with confirmation", () => {
    for (const bad of [
      "https://seat-invitation.vercel.app",
      "http://seat-invitation-git-x.vercel.app",
      "https://seat-invitation-git-x.vercel.app.evil.example",
      "https://example.com",
    ]) {
      const host = new URL(bad).hostname;
      expect(() =>
        assertPreviewOrLoopbackTarget(bad, { LOAD_PREVIEW_CONFIRM: host }),
      ).toThrow();
    }
    // Mutating load never leaves loopback, preview included.
    expect(() => assertLoopbackLoadTarget(preview)).toThrow();
  });
});

describe("maturity B — scratch PG guard", () => {
  it("loopback scratch-named databases pass; everything else refuses", () => {
    expect(assertScratchPgUrl("postgres://u:p@localhost:5432/seat_drill_a").database)
      .toBe("seat_drill_a");
    expect(assertScratchPgUrl("postgresql://u:p@127.0.0.1/seat-load-test").database)
      .toBe("seat-load-test");
    for (const bad of [
      "postgres://u:p@ep-x-pooler.aws.neon.tech/seat_drill",
      "postgres://u:p@localhost:5432/seat_invitation",
      "postgres://u:p@localhost:5432/postgres",
      "mysql://u:p@localhost/seat_drill",
      "not-a-url",
      // Query params redirect pg's own parser past the hostname
      // check (pg-connection-string: ?host= overrides the URL host),
      // so a loopback-looking URL could seed/restore a remote DB.
      "postgres://u:p@localhost/seat_drill?host=ep-x.aws.neon.tech",
      "postgres://u:p@localhost/seat_drill?hostaddr=203.0.113.9",
      "postgres://u:p@localhost/seat_drill?sslmode=require",
    ]) {
      expect(() => assertScratchPgUrl(bad)).toThrow();
    }
  });
});

describe("maturity B — pool idle-exit + stats", () => {
  it("createPgPool sets allowExitOnIdle and keeps the budget", async () => {
    const pool = createPgPool("postgresql://u:p@127.0.0.1:1/scratch");
    try {
      const opts = pool.options as unknown as Record<string, unknown>;
      expect(opts.allowExitOnIdle).toBe(true);
      expect(opts.max).toBe(2);
      expect(poolStats(pool)).toEqual({ total: 0, idle: 0, waiting: 0 });
    } finally {
      await pool.end();
    }
  });
});

describe("maturity B — door sync poller + poll-night plan", () => {
  it("door outbox sync no longer uses a bare setInterval", () => {
    const view = fs.readFileSync("src/features/door/door-view.tsx", "utf8");
    expect(view).not.toContain("setInterval(sync");
    expect(view).toContain("startPoller");
    const ctx = fs.readFileSync("src/components/door/door-ctx.ts", "utf8");
    expect(ctx).toContain("sync: () => Promise<boolean>");
  });

  it("poller offsets spread deterministically across the interval", () => {
    const offsets = planPollerOffsets(300, 3000);
    expect(offsets).toHaveLength(300);
    expect(Math.min(...offsets)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...offsets)).toBeLessThan(3000);
    // Even spread: no 100 ms bucket holds a synchronised wave.
    const buckets = new Map<number, number>();
    for (const o of offsets) {
      const b = Math.floor(o / 100);
      buckets.set(b, (buckets.get(b) ?? 0) + 1);
    }
    expect(Math.max(...buckets.values())).toBeLessThanOrEqual(20);
    expect(planPollerOffsets(300, 3000)).toEqual(offsets);
  });

  it("poll-night verdict fails on errors or budget breach, passes clean", () => {
    expect(pollNightVerdict({ errors: 0, p95Ms: 120 }, 500).ok).toBe(true);
    expect(pollNightVerdict({ errors: 3, p95Ms: 120 }, 500).ok).toBe(false);
    expect(pollNightVerdict({ errors: 0, p95Ms: 900 }, 500).ok).toBe(false);
  });
});
