/**
 * S-17 (full-team round, Phase 2) — the dashboard's two 3 s pollers
 * are merged into ONE tick (40 → 20 req/min per tab).
 *
 * What changed:
 * - the hold-request fingerprint (requestsVersion) folds into
 *   eventVersion, so the version moves on a new request, an approval,
 *   AND a denial — a denial changes no seat, so the old fingerprint
 *   never moved on it, which is why the queue needed its own poller.
 * - the numbers-deadline frozen flag folds in too: the approvals GET
 *   sweeps deadline-passed requests, and that sweep used to be
 *   triggered by the queue's own 3 s interval — without a fingerprint
 *   move at the deadline, a dashboard left open across the deadline
 *   would never sweep.
 * - ApprovalQueue keeps no interval of its own; it reloads on mount,
 *   on the dashboard's approvalRefresh signal, and after decide/bulk.
 *
 * The behavioural pins below prove the fingerprint moves in every
 * case the merged tick must catch; the structural pins prove there
 * is exactly one 3 s poller left on the dashboard.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import {
  eventVersion,
  requestsVersion,
  setNumbersDeadline,
  updateEventSettings,
} from "@/features/events";
import { listSeats } from "@/features/seating";
import { saveGuests } from "@/features/guests";
import { createHoldRequest, decideHoldRequest } from "@/features/guests";

await useTempDb();

async function approvalEvent(name: string) {
  const event = await makeEvent(`${name} ${Date.now()}-${Math.random()}`);
  await updateEventSettings(event.id, { pickMode: "approval" });
  return event;
}

describe("S-17 — the version fingerprint carries hold requests", () => {
  it("moves when a hold request is created", async () => {
    const event = await approvalEvent("S17 create");
    const [guest] = await saveGuests(event.id, [{ name: "Dana", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0]!;
    const before = await eventVersion(event.id);
    const beforeReq = await requestsVersion(event.id);
    await createHoldRequest(guest.id, seat.id);
    expect(await eventVersion(event.id)).not.toBe(before);
    expect(await requestsVersion(event.id)).not.toBe(beforeReq);
  });

  it("moves when a hold request is DENIED — the case the old fingerprint missed", async () => {
    const event = await approvalEvent("S17 deny");
    const [guest] = await saveGuests(event.id, [{ name: "Omar", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0]!;
    const req = await createHoldRequest(guest.id, seat.id);
    const before = await eventVersion(event.id);
    const beforeReq = await requestsVersion(event.id);
    await decideHoldRequest(event.id, req.id, false, "Table is for VIPs");
    // The denial changes NO seat and NO guest row — the seat is still
    // FREE and the guest still INVITED. The old fingerprint (seat +
    // guest COUNTs only) would not have moved at all.
    expect((await listSeats(event.id)).find((s) => s.id === seat.id)!.status).toBe("FREE");
    expect(await eventVersion(event.id)).not.toBe(before);
    expect(await requestsVersion(event.id)).not.toBe(beforeReq);
  });

  it("moves when a hold request is APPROVED", async () => {
    const event = await approvalEvent("S17 approve");
    const [guest] = await saveGuests(event.id, [{ name: "Sara", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0]!;
    const req = await createHoldRequest(guest.id, seat.id);
    const before = await eventVersion(event.id);
    await decideHoldRequest(event.id, req.id, true);
    expect(await eventVersion(event.id)).not.toBe(before);
  });

  it("moves when the numbers deadline passes, and not on a deadline move that stays in the future", async () => {
    const event = await makeEvent(`S17 deadline ${Date.now()}-${Math.random()}`);
    const vOpen = await eventVersion(event.id);
    // Past deadline → frozen flips 0 → 1.
    await setNumbersDeadline(event.id, new Date(Date.now() - 60_000).toISOString());
    const vFrozen = await eventVersion(event.id);
    expect(vFrozen).not.toBe(vOpen);
    // Moved back to the future → frozen flips 1 → 0.
    await setNumbersDeadline(event.id, new Date(Date.now() + 3_600_000).toISOString());
    const vFuture = await eventVersion(event.id);
    expect(vFuture).not.toBe(vFrozen);
    expect(vFuture).toBe(vOpen);
    // Cleared entirely → still unfrozen, no spurious move.
    await setNumbersDeadline(event.id, null);
    expect(await eventVersion(event.id)).toBe(vFuture);
  });
});

describe("S-17 — one poller per dashboard tab (structural pins)", () => {
  const read = (p: string) => fs.readFileSync(path.resolve("src/components", p), "utf8");
  const composer = read("Dashboard.tsx");
  const hook = read("dashboard/useDashboard.ts");
  const queue = read("dashboard/ApprovalQueue.tsx");

  it("ApprovalQueue keeps no interval of its own", () => {
    expect(queue).not.toContain("setInterval");
    expect(queue).toContain("refreshSignal");
  });

  it("the dashboard hook owns the single 3 s version tick and the queue signal", () => {
    // Slice A: the one poller is startPoller (no overlap/jitter/
    // backoff), still exactly one, still the 3 s cadence — now
    // phase-aware urgent (Inventory40): 3 s far/live, stops 12 h
    // after start, never the guest 30 s far cadence.
    expect(hook.match(/startPoller\(/g)?.length ?? 0).toBe(1);
    expect(hook).toContain("phasePollBaseMs(eventDate, Date.now(), true)");
    expect(hook).not.toContain("setInterval");
    expect(hook).toContain("setApprovalRefresh((n) => n + 1)");
    // Final-A ratchet: DashboardState lives in dashboard-types.ts;
    // the hook re-exports it, the signal field stays declared.
    expect(hook).toContain('export type { DashboardData, DashboardState } from "./dashboard-types"');
    expect(read("dashboard/dashboard-types.ts")).toContain("approvalRefresh: number");
  });

  it("the composer wires the queue to the hook's signal", () => {
    expect(composer).toContain("refreshSignal={d.approvalRefresh}");
    expect(composer).toContain("<ApprovalQueue");
  });
});
