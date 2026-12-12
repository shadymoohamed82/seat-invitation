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
import { deleteEvent, getEvent } from "@/features/events";
import {
  DEMO_EVENT_ID,
  LIVE_VERIFICATION_CUTOFF,
  cleanupLiveVerificationEvents,
  ensureDemoSeeded,
  resetDemoEvent,
} from "@/features/events";
import { updateEventSettings } from "@/features/events";

await useTempDb();

async function setCreatedAt(id: string, createdAt: string): Promise<void> {
  await (await getDb()).prepare(`UPDATE events SET created_at = ? WHERE id = ?`).run(createdAt, id);
}

describe("ensureDemoSeeded self-healing", () => {
  it("seeds the demo on an empty database", async () => {
    const seeded = await ensureDemoSeeded();
    expect(seeded).toBeTruthy();
    expect(seeded!.event.id).toBe(DEMO_EVENT_ID);
    expect(await getEvent(DEMO_EVENT_ID)).toBeTruthy();
  });

  it("returns null when the demo already exists", async () => {
    await ensureDemoSeeded();
    expect(await ensureDemoSeeded()).toBeNull();
  });

  it("re-seeds the demo after it is deleted, leaving other events alone", async () => {
    await ensureDemoSeeded();
    const other = await makeEvent(`Seed keeps ${Date.now()}-${Math.random()}`);
    expect(await deleteEvent(DEMO_EVENT_ID)).toBe(true);
    expect(await getEvent(DEMO_EVENT_ID)).toBeUndefined();
    const seeded = await ensureDemoSeeded();
    expect(seeded).toBeTruthy();
    expect(seeded!.event.id).toBe(DEMO_EVENT_ID);
    expect(await getEvent(other.id)).toBeTruthy();
  });

  it("seeds the demo as general+open — the public try-it path survives a reseed", async () => {
    await ensureDemoSeeded();
    const demo = await getEvent(DEMO_EVENT_ID);
    expect(demo?.linkMode).toBe("general");
    expect(demo?.generalOpen).toBe(true);
  });

  it("a reset reopens the demo as general+open after a visitor flips it private — and never touches the door PIN (DF-87)", async () => {
    await ensureDemoSeeded();
    // A visitor flips the demo to a private link in explore mode.
    await updateEventSettings(DEMO_EVENT_ID, { linkMode: "private", generalOpen: false });
    expect((await getEvent(DEMO_EVENT_ID))?.linkMode).toBe("private");
    expect(await resetDemoEvent()).toBe(true);
    const after = await getEvent(DEMO_EVENT_ID);
    expect(after?.linkMode).toBe("general");
    expect(after?.generalOpen).toBe(true);
    // DF-87 is deferred to the very end: the reset still leaves the
    // demo door PIN-less (NULL), exactly as before this round.
    const pinRow = row<{ door_pin: string | null }>(
      await (await getDb()).prepare(`SELECT door_pin FROM events WHERE id = ?`).get(DEMO_EVENT_ID),
    );
    expect(pinRow?.door_pin).toBeNull();
  });
});

describe("cleanupLiveVerificationEvents", () => {
  it("deletes only exact-name events created before the cutoff", async () => {
    const old = await makeEvent("Live Verification Dinner");
    await setCreatedAt(old.id, "2026-12-02T10:08:15.192Z");
    const newer = await makeEvent("Live Verification Dinner");
    await setCreatedAt(newer.id, "2026-12-05T10:00:00.000Z");
    const otherName = await makeEvent("Some Other Dinner");
    await setCreatedAt(otherName.id, "2026-12-02T10:08:15.192Z");
    await ensureDemoSeeded();

    expect(await cleanupLiveVerificationEvents()).toBe(1);
    expect(await getEvent(old.id)).toBeUndefined();
    expect(await getEvent(newer.id)).toBeTruthy();
    expect(await getEvent(otherName.id)).toBeTruthy();
    expect(await getEvent(DEMO_EVENT_ID)).toBeTruthy();
    // Second run finds nothing — naturally one-time.
    expect(await cleanupLiveVerificationEvents()).toBe(0);
  });

  it("also deletes the v2.2.1 orphan rule ('Delete Test Dinner')", async () => {
    // The redeploy agent's first delete-test script crashed after
    // creating the event, losing its host secret — same pattern, same
    // guard: exact name + before the cutoff only.
    const orphan = await makeEvent("Delete Test Dinner");
    await setCreatedAt(orphan.id, "2026-12-02T11:15:00.000Z");
    const newer = await makeEvent("Delete Test Dinner");
    await setCreatedAt(newer.id, "2026-12-05T10:00:00.000Z");
    expect(await cleanupLiveVerificationEvents()).toBe(1);
    expect(await getEvent(orphan.id)).toBeUndefined();
    expect(await getEvent(newer.id)).toBeTruthy();
    expect(await cleanupLiveVerificationEvents()).toBe(0);
  });

  it("also deletes the v2.4 orphan rule ('V24 Live Proof', tight cutoff)", async () => {
    // The v2.4 live-verification curl probe created the event and the
    // truncated output lost its host secret — same pattern as the
    // v2.2.1 orphan, but with a TIGHT cutoff: the verification
    // driver's own fresh event shares the name, created after it.
    const orphan = await makeEvent("V24 Live Proof");
    await setCreatedAt(orphan.id, "2026-12-02T14:17:48.359Z");
    const newer = await makeEvent("V24 Live Proof");
    await setCreatedAt(newer.id, "2026-12-02T14:30:00.000Z");
    expect(await cleanupLiveVerificationEvents()).toBe(1);
    expect(await getEvent(orphan.id)).toBeUndefined();
    expect(await getEvent(newer.id)).toBeTruthy();
    expect(await cleanupLiveVerificationEvents()).toBe(0);
  });

  it("also deletes the v2.4.3 orphan rule ('V24 Live Proof Run 2', tight cutoff)", async () => {
    // The v2.4 live-verification driver's first run crashed after
    // creating the event + importing 4 guests, before its delete
    // step, and the rerun wrapper deleted the saved host secret —
    // same orphan pattern, new name. Tight cutoff: the orphan was
    // created 2026-12-02 14:50:32.149Z; a same-name event created
    // after the cutoff survives.
    const orphan = await makeEvent("V24 Live Proof Run 2");
    await setCreatedAt(orphan.id, "2026-12-02T14:50:32.149Z");
    const newer = await makeEvent("V24 Live Proof Run 2");
    await setCreatedAt(newer.id, "2026-12-02T15:10:00.000Z");
    expect(await cleanupLiveVerificationEvents()).toBe(1);
    expect(await getEvent(orphan.id)).toBeUndefined();
    expect(await getEvent(newer.id)).toBeTruthy();
    expect(await cleanupLiveVerificationEvents()).toBe(0);
  });

  it("also deletes the v2.5 rule ('V25 Live Proof', cutoff 2026-12-02T18:15)", async () => {
    // v2.5: every live-verification event shares this name on
    // purpose, so one rule covers all of them if the driver's delete
    // step is ever skipped. The cutoff was 17:36Z and never fired —
    // the finisher found the orphans were actually created
    // 17:57–18:08Z (five "V25 Live Proof", five 120-char "A" names,
    // two "V25 UI Create"), so the cutoff moved to 18:15Z and the
    // "V25 UI Create" name got its own rule. A same-name event
    // created after the cutoff survives (the finisher's own runs
    // use different names and are deleted by the probe itself).
    const orphan = await makeEvent("V25 Live Proof");
    await setCreatedAt(orphan.id, "2026-12-02T18:07:18.944Z");
    const longName = await makeEvent("A".repeat(120));
    await setCreatedAt(longName.id, "2026-12-02T18:07:43.611Z");
    const uiCreate = await makeEvent("V25 UI Create");
    await setCreatedAt(uiCreate.id, "2026-12-02T18:08:00.902Z");
    const newer = await makeEvent("V25 Live Proof");
    await setCreatedAt(newer.id, "2026-12-02T18:20:00.000Z");
    expect(await cleanupLiveVerificationEvents()).toBe(3);
    expect(await getEvent(orphan.id)).toBeUndefined();
    expect(await getEvent(longName.id)).toBeUndefined();
    expect(await getEvent(uiCreate.id)).toBeUndefined();
    expect(await getEvent(newer.id)).toBeTruthy();
    expect(await cleanupLiveVerificationEvents()).toBe(0);
  });

  it("the cutoff is after the v2.1 verification run", async () => {
    expect(LIVE_VERIFICATION_CUTOFF).toBe("2026-12-03T00:00:00.000Z");
    expect("2026-12-02T10:08:15.192Z" < LIVE_VERIFICATION_CUTOFF).toBe(true);
  });

  it("deletes nothing when there are no scratch events", async () => {
    expect(await cleanupLiveVerificationEvents()).toBe(0);
  });
});
