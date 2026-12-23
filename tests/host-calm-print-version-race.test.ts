/**
 * Lane D — print-run version race. recordPrintRun computed
 * MAX(version)+1 with no lock and idx_print_runs_event is
 * non-unique, so two managers printing at once could both read
 * the same MAX and record the same version number — the door
 * team then cannot tell which print pack is newer. Versions must
 * be distinct and sequential per event under concurrency, and a
 * foreign event's runs must never move another event's numbering.
 */
import { describe, expect, it } from "vitest";
import { createEvent } from "@/features/events";
import { getHostCalmState, recordPrintRun } from "@/features/host-calm";
import { getDb, rows } from "@/lib/db";

const uniq = () => `${Date.now()}-${Math.random()}`;

async function makeCalmEvent(name: string) {
  return createEvent({
    name: `${name} ${uniq()}`,
    date: "2027-06-01T19:00:00.000Z",
    venueId: null,
    linkMode: "general",
    generalOpen: true,
  } as never);
}

async function storedVersions(eventId: string): Promise<number[]> {
  const db = await getDb();
  return rows<{ version: number }>(
    await db
      .prepare(`SELECT version FROM event_print_runs WHERE event_id = ? ORDER BY version ASC`)
      .all(eventId),
  ).map((r) => r.version);
}

describe("recordPrintRun version race", () => {
  it("parallel print runs on one event get distinct sequential versions", async () => {
    const event = await makeCalmEvent("Print Race");
    const runs = await Promise.all(
      Array.from({ length: 8 }, () => recordPrintRun(event.id)),
    );
    expect(runs.map((r) => r.version).sort((a, b) => a - b)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8,
    ]);
    expect(await storedVersions(event.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect((await getHostCalmState(event.id)).lastPrint?.version).toBe(8);
  });

  it("a foreign event's parallel runs never move this event's numbering", async () => {
    const a = await makeCalmEvent("Print Tenant A");
    const b = await makeCalmEvent("Print Tenant B");
    expect((await recordPrintRun(a.id)).version).toBe(1);
    expect((await recordPrintRun(a.id)).version).toBe(2);
    const [bRuns, aRuns] = await Promise.all([
      Promise.all(Array.from({ length: 4 }, () => recordPrintRun(b.id))),
      Promise.all(Array.from({ length: 2 }, () => recordPrintRun(a.id))),
    ]);
    expect(bRuns.map((r) => r.version).sort((x, y) => x - y)).toEqual([1, 2, 3, 4]);
    expect(aRuns.map((r) => r.version).sort((x, y) => x - y)).toEqual([3, 4]);
    expect(await storedVersions(a.id)).toEqual([1, 2, 3, 4]);
    expect(await storedVersions(b.id)).toEqual([1, 2, 3, 4]);
  });

  it("a nonexistent event records nothing", async () => {
    const ghost = `no-such-event-${uniq()}`;
    await expect(recordPrintRun(ghost)).rejects.toThrow();
    expect(await storedVersions(ghost)).toEqual([]);
  });
});
