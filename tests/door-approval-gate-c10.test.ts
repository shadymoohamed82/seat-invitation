/**
 * C#10 — door approval gate (market-readiness fixes, Shady 2026-12-09):
 * the door REFUSES an unapproved general-link guest with a "waiting
 * for host approval" refusal (NOT_APPROVED); the guest shows to the
 * host as pending approval — visible, not hidden, not counted in
 * arrived/expected — on the still-outside list AND the dashboard
 * counts. The seatless-door decision stands: an INVITED (approved)
 * guest with a valid code on a seatless event is let in as ARRIVED
 * with no confirm step. The gate applies to general-link guests
 * whose approval is pending (approved = 0), not to invited guests.
 *
 * Covered here, in one place:
 * - checkIn() refuses unapproved guests on BOTH paths (seated and
 *   seatless), by code AND by guest id (manual name-list path);
 * - an approved guest enters on both paths (seatless with no
 *   confirm; seated after confirm);
 * - stillOutside() splits the lists: approved outside vs pending
 *   approval, and arrived + outside == expected in people-units
 *   (hand-verified example below);
 * - eventStats() agrees: invited/confirmed/arrived count approved
 *   guests only, pendingApproval counts the unapproved in people;
 * - syncCheckIns() marks the refusal permanent, so the offline
 *   outbox drops it instead of retrying forever.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { createEvent, eventStats, updateEventSettings } from "@/features/events";
import { approveGuest, getGuestById, registerGeneralGuest, saveGuests } from "@/features/guests";
import { checkIn, stillOutside, syncCheckIns } from "@/features/checkin";
import { confirmBooking, declineInvitation, holdSeat } from "@/features/seating";
import { listSeats } from "@/features/seating";
import { newOperationId } from "@/lib/tokens";

await useTempDb();

const SCAN_AT = "2027-03-12T19:02:00.000Z";

async function confirmGuest(eventId: string, guestId: string, seats: number): Promise<void> {
  const free = (await listSeats(eventId)).filter((s) => s.status === "FREE");
  for (let i = 0; i < seats; i++) {
    await holdSeat(guestId, free[i].id);
  }
  await confirmBooking(guestId, "Meat dish", null);
}

describe("C#10 — door refuses unapproved general-link guests", () => {
  let eventId: string;

  beforeEach(async () => {
    const event = await makeEvent(`C10 door ${Date.now()}-${Math.random()}`);
    eventId = event.id;
    await updateEventSettings(eventId, { linkMode: "general", generalOpen: true, pickMode: "approval" });
  });

  it("a seated unapproved guest is refused NOT_APPROVED, by code and by guest id", async () => {
    const guest = await registerGeneralGuest(eventId, "Walk In");
    expect(guest.approved).toBe(false);
    const byCode = await checkIn({
      operationId: newOperationId(),
      code: guest.entryCode!,
      scannedAt: SCAN_AT,
      eventId,
    });
    expect(byCode.ok).toBe(false);
    if (!byCode.ok) {
      expect(byCode.error).toBe("NOT_APPROVED");
      expect(byCode.message).toMatch(/hasn't approved/);
    }
    // Manual name-list path: same gate, same refusal.
    const byId = await checkIn({
      operationId: newOperationId(),
      guestId: guest.id,
      method: "manual-name",
      scannedAt: SCAN_AT,
      eventId,
    });
    expect(byId.ok).toBe(false);
    if (!byId.ok) expect(byId.error).toBe("NOT_APPROVED");
    expect((await getGuestById(guest.id))?.status).toBe("INVITED");
    expect((await getGuestById(guest.id))?.checkedInAt).toBeNull();
  });

  it("the offline outbox treats the refusal as permanent", async () => {
    const guest = await registerGeneralGuest(eventId, "Walk In");
    const { accepted, rejected } = await syncCheckIns([
      { operationId: newOperationId(), code: guest.entryCode!, scannedAt: SCAN_AT, eventId },
    ]);
    expect(accepted).toHaveLength(0);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].error).toBe("NOT_APPROVED");
    expect(rejected[0].permanent).toBe(true);
  });

  it("after approval the same guest hits the booking gate, then enters after confirming", async () => {
    const guest = await registerGeneralGuest(eventId, "Walk In");
    await approveGuest(guest.id);
    const before = await checkIn({
      operationId: newOperationId(),
      code: guest.entryCode!,
      scannedAt: SCAN_AT,
      eventId,
    });
    expect(before.ok).toBe(false);
    if (!before.ok) expect(before.error).toBe("NOT_CONFIRMED");
    await confirmGuest(eventId, guest.id, 1);
    const after = await checkIn({
      operationId: newOperationId(),
      code: guest.entryCode!,
      scannedAt: SCAN_AT,
      eventId,
    });
    expect(after.ok).toBe(true);
    if (after.ok) expect(after.alreadyEntered).toBe(false);
  });

  it("counts agree across door and dashboard — hand-verified people-units example", async () => {
    // Approved A: party 2, invited, still outside.
    const [a] = await saveGuests(eventId, [{ name: "Approved A", partySize: 2 }]);
    // Approved B: party 3, confirmed on 3 seats, still outside.
    const [b] = await saveGuests(eventId, [{ name: "Approved B", partySize: 3 }]);
    await confirmGuest(eventId, b.id, 3);
    // Approved C: party 1, confirmed on 1 seat, already inside.
    const [c] = await saveGuests(eventId, [{ name: "Approved C", partySize: 1 }]);
    await confirmGuest(eventId, c.id, 1);
    const entered = await checkIn({
      operationId: newOperationId(),
      code: c.entryCode!,
      scannedAt: SCAN_AT,
      eventId,
    });
    expect(entered.ok).toBe(true);
    // Unapproved D: party 4 from the general link, waiting.
    const d = await registerGeneralGuest(eventId, "Walk In D");
    // D registers with party 1; grow it to 4 so the people-units
    // math has a real unapproved party to exclude.
    const { getDb } = await import("@/lib/db");
    await (await getDb()).prepare(`UPDATE guests SET party_size = 4 WHERE id = ?`).run(d.id);

    const outside = await stillOutside(eventId);
    // expected counts APPROVED only: 2 + 3 + 1 = 6.
    expect(outside.expected).toBe(6);
    // The still-outside list holds A (2) + B (3) = 5 people.
    const outsidePeople = outside.stillOutside.reduce((sum, g) => sum + g.partySize, 0);
    expect(outsidePeople).toBe(5);
    expect(outside.stillOutside.map((g) => g.guestId).sort()).toEqual([a.id, b.id].sort());
    // arrived = expected − outside = 1 (C), and the sum adds up.
    expect(outside.arrived).toBe(1);
    expect(outside.arrived + outsidePeople).toBe(outside.expected);
    // Pending approval is VISIBLE (D, 4 people) and counted nowhere.
    expect(outside.pendingApproval).toHaveLength(1);
    expect(outside.pendingApproval[0].guestId).toBe(d.id);
    expect(outside.pendingApproval.reduce((sum, g) => sum + g.partySize, 0)).toBe(4);

    const stats = await eventStats(eventId);
    expect(stats.invited).toBe(6);
    expect(stats.confirmed).toBe(4); // B's 3 seats + C's 1 seat
    expect(stats.arrived).toBe(1); // C's seat
    expect(stats.pending).toBe(2); // A
    expect(stats.declined).toBe(0);
    expect(stats.pendingApproval).toBe(4); // D, in people
    expect(stats.meals["Meat dish"]).toBe(4); // B's 3 + C's 1 seats
  });
});

describe("C#10 — seatless events: the gate, not the let-in, decides for unapproved guests", () => {
  it("an unapproved guest is refused; an approved invited guest walks in with no confirm", async () => {
    const event = await createEvent({
      name: `C10 seatless ${Date.now()}-${Math.random()}`,
      date: "2027-03-12T19:00:00",
      venueId: null,
      linkMode: "general",
      generalOpen: true,
      pickMode: "approval",
    });
    const [invited] = await saveGuests(event.id, [{ name: "Invited Guest", partySize: 2 }]);
    const walkIn = await registerGeneralGuest(event.id, "Walk In");
    const refused = await checkIn({
      operationId: newOperationId(),
      code: walkIn.entryCode!,
      scannedAt: SCAN_AT,
      eventId: event.id,
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.error).toBe("NOT_APPROVED");

    // The seatless decision stands for the APPROVED guest: no
    // confirm step, in as ARRIVED.
    const entered = await checkIn({
      operationId: newOperationId(),
      code: invited.entryCode!,
      scannedAt: SCAN_AT,
      eventId: event.id,
    });
    expect(entered.ok).toBe(true);
    expect((await getGuestById(invited.id))?.status).toBe("ARRIVED");

    // An approved general-link guest enters the same way.
    await approveGuest(walkIn.id);
    const approvedIn = await checkIn({
      operationId: newOperationId(),
      code: walkIn.entryCode!,
      scannedAt: SCAN_AT,
      eventId: event.id,
    });
    expect(approvedIn.ok).toBe(true);

    const outside = await stillOutside(event.id);
    expect(outside.expected).toBe(3); // 2 + 1, approved only
    expect(outside.arrived).toBe(3);
    expect(outside.stillOutside).toHaveLength(0);
    expect(outside.pendingApproval).toHaveLength(0);
  });

  it("stillOutside keeps an unapproved guest out of the sum while they wait", async () => {
    const event = await createEvent({
      name: `C10 seatless counts ${Date.now()}-${Math.random()}`,
      date: "2027-03-12T19:00:00",
      venueId: null,
      linkMode: "general",
      generalOpen: true,
      pickMode: "approval",
    });
    await saveGuests(event.id, [{ name: "Approved party", partySize: 2 }]);
    const walkIn = await registerGeneralGuest(event.id, "Walk in");
    const refused = await checkIn({
      operationId: newOperationId(),
      code: walkIn.entryCode!,
      scannedAt: SCAN_AT,
      eventId: event.id,
    });
    expect(refused.ok).toBe(false);
    const result = await stillOutside(event.id);
    const outsidePeople = result.stillOutside.reduce((sum, g) => sum + g.partySize, 0);
    expect(result.expected).toBe(2);
    expect(outsidePeople).toBe(2);
    expect(result.arrived).toBe(0);
    expect(result.arrived + outsidePeople).toBe(result.expected);
    expect(result.pendingApproval).toHaveLength(1);
    expect(result.pendingApproval[0].guestId).toBe(walkIn.id);
  });
});

describe("C#10 follow-up (fix round) — pendingApproval count and list agree", () => {
  /**
   * The verifier's low-severity code note: eventStats.pendingApproval
   * counted ALL approved = 0 guests regardless of status, while the
   * still-outside pending list filters status IN ('INVITED',
   * 'CONFIRMED'). A guest who declines BEFORE the host approves them
   * — reachable: a general-link guest can hit "Can't make it" while
   * still unapproved — was counted in the dashboard number but
   * appeared in no list. The count now uses the same filter as the
   * list, so the two agree in both directions.
   */
  it("a declined unapproved guest is counted nowhere and listed nowhere", async () => {
    const event = await createEvent({
      name: `C10 declined-unapproved ${Date.now()}-${Math.random()}`,
      date: "2027-03-12T19:00:00",
      venueId: null,
      linkMode: "general",
      generalOpen: true,
      pickMode: "approval",
    });
    const walkIn = await registerGeneralGuest(event.id, "Walk In Then Declines");
    expect(walkIn.approved).toBe(false);
    await declineInvitation(walkIn.id);
    expect((await getGuestById(walkIn.id))?.status).toBe("DECLINED");

    const stats = await eventStats(event.id);
    expect(stats.pendingApproval).toBe(0);
    // The status buckets are approved-only by design (C#10): an
    // unapproved guest is counted NOWHERE, not even in `declined`
    // — they never held an approved invitation to decline. What
    // matters is that pendingApproval does not claim them either.
    expect(stats.declined).toBe(0);
    expect(stats.invited).toBe(0);
    const outside = await stillOutside(event.id);
    expect(outside.pendingApproval).toHaveLength(0);
    expect(
      outside.pendingApproval.map((g) => g.guestId),
    ).not.toContain(walkIn.id);
    expect(outside.stillOutside.map((g) => g.guestId)).not.toContain(
      walkIn.id,
    );
  });

  it("an invited/confirmed unapproved guest is counted once and listed once", async () => {
    const event = await createEvent({
      name: `C10 waiting-agree ${Date.now()}-${Math.random()}`,
      date: "2027-03-12T19:00:00",
      venueId: null,
      linkMode: "general",
      generalOpen: true,
      pickMode: "approval",
    });
    const waiting = await registerGeneralGuest(event.id, "Still Waiting");
    const stats = await eventStats(event.id);
    expect(stats.pendingApproval).toBe(1);
    const outside = await stillOutside(event.id);
    expect(outside.pendingApproval).toHaveLength(1);
    expect(outside.pendingApproval[0].guestId).toBe(waiting.id);
    expect(
      outside.pendingApproval.reduce((sum, g) => sum + g.partySize, 0),
    ).toBe(stats.pendingApproval);
  });
});
