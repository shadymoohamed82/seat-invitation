/**
 * Demo seed + scratch cleanup tests (v2.2).
 *
 * The demo is a fixture, not user data: the seed re-creates it whenever
 * it is missing — including after a visitor deletes it in explore mode
 * — and never touches any other event. The one-time cleanup deletes
 * ONLY events named exactly "Live Verification Dinner" created before
 * the 2026-12-03 cutoff (the v2.1 live-verification run); a future
 * event that happens to share the name is never touched.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { getDb, row } from "@/lib/db";
import { deleteEvent, getEvent } from "@/lib/events";
import {
  DEMO_EVENT_ID,
  LIVE_VERIFICATION_CUTOFF,
  cleanupLiveVerificationEvents,
  ensureDemoSeeded,
} from "@/lib/demo";

useTempDb();

function setCreatedAt(id: string, createdAt: string): void {
  getDb().prepare(`UPDATE events SET created_at = ? WHERE id = ?`).run(createdAt, id);
}

describe("ensureDemoSeeded self-healing", () => {
  it("seeds the demo on an empty database", () => {
    const seeded = ensureDemoSeeded();
    expect(seeded).toBeTruthy();
    expect(seeded!.event.id).toBe(DEMO_EVENT_ID);
    expect(getEvent(DEMO_EVENT_ID)).toBeTruthy();
  });

  it("returns null when the demo already exists", () => {
    ensureDemoSeeded();
    expect(ensureDemoSeeded()).toBeNull();
  });

  it("re-seeds the demo after it is deleted, leaving other events alone", () => {
    ensureDemoSeeded();
    const other = makeEvent(`Seed keeps ${Date.now()}-${Math.random()}`);
    expect(deleteEvent(DEMO_EVENT_ID)).toBe(true);
    expect(getEvent(DEMO_EVENT_ID)).toBeUndefined();
    const seeded = ensureDemoSeeded();
    expect(seeded).toBeTruthy();
    expect(seeded!.event.id).toBe(DEMO_EVENT_ID);
    expect(getEvent(other.id)).toBeTruthy();
  });
});

describe("cleanupLiveVerificationEvents", () => {
  it("deletes only exact-name events created before the cutoff", () => {
    const old = makeEvent("Live Verification Dinner");
    setCreatedAt(old.id, "2026-12-02T10:08:15.192Z");
    const newer = makeEvent("Live Verification Dinner");
    setCreatedAt(newer.id, "2026-12-05T10:00:00.000Z");
    const otherName = makeEvent("Some Other Dinner");
    setCreatedAt(otherName.id, "2026-12-02T10:08:15.192Z");
    ensureDemoSeeded();

    expect(cleanupLiveVerificationEvents()).toBe(1);
    expect(getEvent(old.id)).toBeUndefined();
    expect(getEvent(newer.id)).toBeTruthy();
    expect(getEvent(otherName.id)).toBeTruthy();
    expect(getEvent(DEMO_EVENT_ID)).toBeTruthy();
    // Second run finds nothing — naturally one-time.
    expect(cleanupLiveVerificationEvents()).toBe(0);
  });

  it("also deletes the v2.2.1 orphan rule ('Delete Test Dinner')", () => {
    // The redeploy agent's first delete-test script crashed after
    // creating the event, losing its host secret — same pattern, same
    // guard: exact name + before the cutoff only.
    const orphan = makeEvent("Delete Test Dinner");
    setCreatedAt(orphan.id, "2026-12-02T11:15:00.000Z");
    const newer = makeEvent("Delete Test Dinner");
    setCreatedAt(newer.id, "2026-12-05T10:00:00.000Z");
    expect(cleanupLiveVerificationEvents()).toBe(1);
    expect(getEvent(orphan.id)).toBeUndefined();
    expect(getEvent(newer.id)).toBeTruthy();
    expect(cleanupLiveVerificationEvents()).toBe(0);
  });

  it("also deletes the v2.4 orphan rule ('V24 Live Proof', tight cutoff)", () => {
    // The v2.4 live-verification curl probe created the event and the
    // truncated output lost its host secret — same pattern as the
    // v2.2.1 orphan, but with a TIGHT cutoff: the verification
    // driver's own fresh event shares the name, created after it.
    const orphan = makeEvent("V24 Live Proof");
    setCreatedAt(orphan.id, "2026-12-02T14:17:48.359Z");
    const newer = makeEvent("V24 Live Proof");
    setCreatedAt(newer.id, "2026-12-02T14:30:00.000Z");
    expect(cleanupLiveVerificationEvents()).toBe(1);
    expect(getEvent(orphan.id)).toBeUndefined();
    expect(getEvent(newer.id)).toBeTruthy();
    expect(cleanupLiveVerificationEvents()).toBe(0);
  });

  it("the cutoff is after the v2.1 verification run", () => {
    expect(LIVE_VERIFICATION_CUTOFF).toBe("2026-12-03T00:00:00.000Z");
    expect("2026-12-02T10:08:15.192Z" < LIVE_VERIFICATION_CUTOFF).toBe(true);
  });

  it("deletes nothing when there are no scratch events", () => {
    expect(cleanupLiveVerificationEvents()).toBe(0);
  });
});
