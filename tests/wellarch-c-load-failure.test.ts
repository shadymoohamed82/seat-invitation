/**
 * Well-Architected slice C — load/failure harness proofs.
 *
 * Pins the harness itself (guards, knee detection, backoff retry,
 * fault wrapper) plus the product invariants the harness measures,
 * at small scale so CI stays fast: reconnect replay creates no new
 * rows, racing retries of one operationId land exactly once, and a
 * slow/down database errors honestly then recovers with data
 * intact. Full-scale numbers come from running the script
 * (docs/well-architected.md), never from this file.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import {
  FaultAdapter,
  assertScratchEnv,
  findKnee,
  retryWithBackoff,
  runConcurrent,
  type LevelResult,
} from "../scripts/wellarch-helpers";
import { __setDbForTests, getDb, rows } from "@/lib/db";
import { newOperationId } from "@/lib/tokens";
import { checkIn, syncCheckIns } from "@/features/checkin";
import { inviteVersionByToken } from "@/features/events";
import { saveGuests } from "@/features/guests";
import { confirmBooking, holdSeat, listSeats } from "@/features/seating";

await useTempDb();

const SCAN_AT = "2027-03-12T19:02:00.000Z";

function level(
  concurrency: number,
  opsPerSec: number,
  p95: number,
): LevelResult {
  return {
    concurrency,
    opsPerSec,
    wallMs: 1000,
    count: 100,
    errors: 0,
    p50: p95 / 2,
    p95,
    p99: p95,
    max: p95,
  };
}

describe("scratch guard (loopback/scratch only, no prod)", () => {
  it("refuses any DATABASE_URL outright", () => {
    expect(() =>
      assertScratchEnv({ DATABASE_URL: "postgres://u:p@host/db" }),
    ).toThrow(/DATABASE_URL is set/);
  });

  it("refuses a DATABASE_PATH outside tmp or not scratch-named", () => {
    expect(() =>
      assertScratchEnv({ DATABASE_PATH: "/home/user/data/prod.db" }, "/tmp"),
    ).toThrow(/Refusing DATABASE_PATH/);
    expect(() =>
      assertScratchEnv({ DATABASE_PATH: "/tmp/live.db" }, "/tmp"),
    ).toThrow(/Refusing DATABASE_PATH/);
  });

  it("accepts unset path and scratch-named tmp path", () => {
    expect(() => assertScratchEnv({}, "/tmp")).not.toThrow();
    expect(() =>
      assertScratchEnv({ DATABASE_PATH: "/tmp/wellarch-scratch.db" }, "/tmp"),
    ).not.toThrow();
  });
});

describe("knee detection", () => {
  it("fires on p95 budget breach at any level", () => {
    const knee = findKnee([level(1, 1000, 2), level(5, 1100, 900)], 500);
    expect(knee?.concurrency).toBe(5);
    expect(knee?.reason).toMatch(/budget/);
  });

  it("fires when throughput flattens while p95 doubles (c>=25)", () => {
    const knee = findKnee(
      [level(10, 1000, 30), level(25, 1050, 70), level(50, 1060, 140)],
      500,
    );
    expect(knee?.concurrency).toBe(25);
  });

  it("ignores low-concurrency noise and healthy scaling", () => {
    // One stall doubling a small p95 at c=5 is noise, not saturation.
    expect(
      findKnee([level(1, 1300, 1), level(5, 850, 37)], 500),
    ).toBeNull();
    expect(
      findKnee([level(25, 1000, 30), level(50, 1900, 35)], 500),
    ).toBeNull();
  });
});

describe("runConcurrent + retryWithBackoff", () => {
  it("counts errors and completes every op", async () => {
    const r = await runConcurrent(5, 50, async (i) => {
      if (i % 10 === 0) throw new Error("boom");
    });
    expect(r.count).toBe(50);
    expect(r.errors).toBe(5);
    expect(r.opsPerSec).toBeGreaterThan(0);
  });

  it("retries on the poll backoff schedule until success", async () => {
    let calls = 0;
    const r = await retryWithBackoff(
      async () => {
        calls++;
        if (calls < 4) throw new Error("503");
        return "ok";
      },
      { baseMs: 1, maxAttempts: 8, random: () => 0.5 },
    );
    expect(r.value).toBe("ok");
    expect(r.attempts).toBe(4);
    // Delays grow (schedule shape), jitter pinned at midpoint.
    expect(r.delaysMs).toHaveLength(3);
    expect(r.delaysMs[1]!).toBeGreaterThan(r.delaysMs[0]!);
    expect(r.delaysMs[2]!).toBeGreaterThan(r.delaysMs[1]!);
  });

  it("gives up after maxAttempts, surfacing the last error", async () => {
    await expect(
      retryWithBackoff(
        async () => {
          throw new Error("still down");
        },
        { baseMs: 1, maxAttempts: 3, random: () => 0.5 },
      ),
    ).rejects.toThrow("still down");
  });
});

describe("product invariants under failure (small scale)", () => {
  it("reconnect resend + racing retries land exactly once; slow/down DB recovers", async () => {
    const event = await makeEvent(`WellArch C ${Date.now()}`);
    const guests = await saveGuests(
      event.id,
      Array.from({ length: 12 }, (_, i) => ({
        name: `WA Guest ${i + 1}`,
        partySize: 1,
      })),
    );
    const seats = (await listSeats(event.id)).filter(
      (s) => s.status === "FREE",
    );
    for (let i = 0; i < guests.length; i++) {
      await holdSeat(guests[i]!.id, seats[i]!.id);
      await confirmBooking(guests[i]!.id, "Meat", null);
    }

    // Lost-ack batch resend, racing itself.
    const batch = guests.slice(0, 6).map((g) => ({
      operationId: newOperationId(),
      code: g.entryCode!,
      scannedAt: SCAN_AT,
      eventId: event.id,
    }));
    const first = await syncCheckIns(batch);
    expect(first.accepted).toHaveLength(6);
    const [a, b] = await Promise.all([syncCheckIns(batch), syncCheckIns(batch)]);
    for (const resend of [a, b]) {
      expect(resend.accepted).toHaveLength(6);
      expect(
        resend.accepted.every(
          (x) => x.result.ok && x.result.alreadyEntered,
        ),
      ).toBe(true);
    }
    const db = await getDb();
    const rowCount = async (operationId?: string) =>
      rows<{ n: number }>(
        await db
          .prepare(
            operationId
              ? "SELECT COUNT(*) AS n FROM checkin_events WHERE operation_id = ?"
              : `SELECT COUNT(*) AS n FROM checkin_events ce
                 JOIN guests g ON g.id = ce.guest_id WHERE g.event_id = ?`,
          )
          .all(operationId ?? event.id),
      )[0]!.n;
    expect(await rowCount()).toBe(6);

    // Racing retries of one operationId.
    const op = newOperationId();
    const storm = await Promise.all(
      Array.from({ length: 10 }, () =>
        checkIn({
          operationId: op,
          code: guests[6]!.entryCode!,
          scannedAt: SCAN_AT,
          eventId: event.id,
        }),
      ),
    );
    expect(storm.every((r) => r.ok)).toBe(true);
    expect(storm.filter((r) => r.ok && !r.alreadyEntered)).toHaveLength(1);
    expect(await rowCount(op)).toBe(1);

    // Slow DB: poll still answers, latency carries the delay.
    const fault = new FaultAdapter(await getDb());
    await __setDbForTests(fault);
    try {
      fault.delayMs = 20;
      const t0 = performance.now();
      const slow = await inviteVersionByToken(guests[0]!.token!);
      expect(slow).not.toBeNull();
      expect(performance.now() - t0).toBeGreaterThanOrEqual(15);

      // DB down: honest error, never a fake-ok or a hang.
      fault.delayMs = 0;
      fault.failWith = new Error("injected failure");
      await expect(
        inviteVersionByToken(guests[0]!.token!),
      ).rejects.toThrow("injected failure");

      // Recovery: first poll after the fault clears succeeds.
      fault.failWith = null;
      const recovered = await inviteVersionByToken(guests[0]!.token!);
      expect(recovered?.eventId).toBe(event.id);
    } finally {
      fault.delayMs = 0;
      fault.failWith = null;
      await __setDbForTests(null);
    }

    // Integrity: nothing was written or lost through the faults.
    expect(await rowCount()).toBe(7);
  });
});
