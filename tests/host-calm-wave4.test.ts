import { describe, expect, it } from "vitest";
import {
  buildCateringSheet, buildExceptionInbox, cateringDiff, cateringDraft,
  cateringSnapshot, eventPhase, printPackDiff, printPackSnapshot,
} from "@/lib/shared/host-calm";

const g = (over: Record<string, unknown> = {}) => ({
  id: "g1", name: "Mona", status: "CONFIRMED", meal: "Beef", partySize: 1,
  accessRequest: null, note: null, seats: [{ tableLabel: "1", seatLabel: "2" }],
  ...over,
}) as never;

describe("phase-aware tonight", () => {
  const date = "2026-12-20T19:00:00.000Z";
  it("before / during / after", () => {
    expect(eventPhase(date, new Date("2026-12-18T10:00:00Z"))).toBe("before");
    expect(eventPhase(date, new Date("2026-12-20T18:00:00Z"))).toBe("during");
    expect(eventPhase(date, new Date("2026-12-20T21:00:00Z"))).toBe("during");
    expect(eventPhase(date, new Date("2026-12-22T10:00:00Z"))).toBe("after");
    expect(eventPhase("junk", new Date())).toBe("before");
  });
});

describe("exception inbox", () => {
  it("one place, honest empty, phase filters moot items", () => {
    const guests = [
      g({ id: "a", status: "PENDING_APPROVAL", seats: [] }),
      g({ id: "b", status: "INVITED", seats: [] }),
      g({ id: "c", accessRequest: "step-free" }),
      g({ id: "d", status: "DECLINED", seats: [] }),
    ];
    const inbox = buildExceptionInbox(guests, { seatRequests: 2, phase: "before" });
    expect(inbox.map((i) => i.kind)).toEqual(["unapproved", "seat-request", "access", "non-responder"]);
    expect(inbox[0].guestIds).toEqual(["a"]);
    expect(buildExceptionInbox([g()], { seatRequests: 0, phase: "before" })).toEqual([]);
    const after = buildExceptionInbox(guests, { seatRequests: 2, phase: "after" });
    expect(after.map((i) => i.kind)).toEqual([]);
  });
});

describe("catering freeze + diff + draft (never auto-sent)", () => {
  it("snapshot counts seats seated, people seatless; diff is honest", () => {
    const snap = cateringSnapshot([g(), g({ id: "x", meal: "Fish", seats: [{ tableLabel: "1", seatLabel: "3" }, { tableLabel: "1", seatLabel: "4" }] })], true);
    expect(snap).toEqual({ covers: 3, meals: { Beef: 1, Fish: 2 } });
    const later = cateringSnapshot([g(), g({ id: "y", meal: "Beef", seats: [{ tableLabel: "2", seatLabel: "1" }] })], true);
    expect(cateringDiff(snap, later)).toEqual([
      { meal: "Beef", frozen: 1, now: 2, delta: 1 },
      { meal: "Fish", frozen: 2, now: 0, delta: -2 },
    ]);
    const draft = cateringDraft("Dinner", snap, later, { frozen: "Frozen", now: "Now", covers: "Covers" });
    expect(draft).toContain("Beef: 1 → 2 (+1)");
    expect(cateringSnapshot([g({ partySize: 4, seats: [] })], false).covers).toBe(4);
  });
});

describe("HN5 seat-by-seat catering sheet", () => {
  it("per table, per seat, with meal + note + table totals", () => {
    const sheet = buildCateringSheet([
      g({ note: "No nuts" }),
      g({ id: "x", name: "Omar", meal: "Fish", seats: [{ tableLabel: "1", seatLabel: "1" }] }),
      g({ id: "z", status: "INVITED", seats: [] }),
    ]);
    expect(sheet).toHaveLength(1);
    expect(sheet[0].rows.map((r) => r.seatLabel)).toEqual(["1", "2"]);
    expect(sheet[0].rows[1]).toMatchObject({ guestName: "Mona", meal: "Beef", note: "No nuts" });
    expect(sheet[0].mealTotals).toEqual({ Fish: 1, Beef: 1 });
  });
});

describe("print pack version + reprint diff", () => {
  it("hash stable, diff names added/removed/changed cards", () => {
    const a = printPackSnapshot([g()], new Map());
    const b = printPackSnapshot([g(), g({ id: "x", name: "Omar", seats: [{ tableLabel: "1", seatLabel: "5" }] })], new Map());
    expect(a.hash).toBe(printPackSnapshot([g()], new Map()).hash);
    expect(a.hash).not.toBe(b.hash);
    expect(printPackDiff(a, b)).toEqual({ added: ["Omar"], removed: [], changed: [] });
    const c = printPackSnapshot([g({ meal: "Fish" })], new Map());
    expect(printPackDiff(a, c).changed).toEqual(["Mona"]);
    expect(printPackDiff(null, a).added).toEqual(["Mona"]);
  });
});

import { createEvent } from "@/features/events";
import { registerGeneralGuest } from "@/features/guests";
import { getDb } from "@/lib/db";
import {
  freezeCatering, getHostCalmState, recordPrintRun, unfreezeCatering,
} from "@/features/host-calm";

describe("host calm store (migration 031)", () => {
  it("freeze/print round-trip, versions climb, unfreeze clears", async () => {
    const event = await createEvent({
      name: "Calm Dinner", date: "2027-06-01T19:00:00.000Z", venueId: null,
      linkMode: "general", generalOpen: true,
    } as never);
    const fam = await registerGeneralGuest(event.id, "Family of Hassan", { partySize: 5, attending: true });
    const db = await getDb();
    await db.prepare(`UPDATE guests SET status = 'CONFIRMED', approved = 1 WHERE id = ?`).run(fam.id);
    const freeze = await freezeCatering(event.id, false);
    expect(freeze?.snapshot.covers).toBe(5);
    const run1 = await recordPrintRun(event.id);
    const run2 = await recordPrintRun(event.id);
    expect(run1.version).toBe(1);
    expect(run2.version).toBe(2);
    expect(run1.snapshot.hash).toBe(run2.snapshot.hash);
    await unfreezeCatering(event.id);
    const state = await getHostCalmState(event.id);
    expect(state.freeze).toBeNull();
    expect(state.lastPrint?.version).toBe(2);
  });
});
