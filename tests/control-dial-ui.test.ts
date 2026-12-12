/**
 * v2.8 Wave 2 — control dial UI (§c.6 proof test, API level).
 *
 * The proof, end to end: switch an event to Approval → a guest
 * requests a seat → a second guest cannot take it (soft-held: the
 * second request for the same seat is refused) → the host
 * bulk-approves clean → the first guest's hold exists, a request
 * whose seat was taken meanwhile is declined WITH a reason → the
 * guest sees the denial through the requests fingerprint (the seat
 * never changed, so the hall version does not move) → the guest
 * picks another seat. Then switch back to Instant with a pending
 * queue → the host picks a disposition and the queue empties.
 *
 * Plus: the 202 HOLD_PENDING shape, the soft-held seat showing as
 * held in the guest view, auto-approve-clean, bulk approve-all vs
 * approve-clean on flagged requests, and the deadline sweep.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import {
  getEvent,
  requestsVersion,
  updateEventSettings,
} from "@/features/events";
import { listSeats } from "@/features/seating";
import type { SeatView } from "@/lib/types";
import { saveGuests, getGuestById } from "@/features/guests";
import {assignSeatToGuest, confirmBooking, declineInvitation} from "@/features/seating";
import { BookingError } from "@/lib/error-codes";
import { addKeepApart } from "@/features/seating";
import { addSeatingRule } from "@/features/seating";
import { provisionHostSecret } from "@/lib/host-auth";
import {
  createHoldRequest,
  decideBulk,
  decideHoldRequest,
  flagHoldRequest,
  getHoldRequest,
  listHoldRequests,
  listHoldRequestsForGuest,
  sweepDeadlineRequests,
} from "@/features/guests";
import { POST as holdRoute } from "@/app/api/invite/[token]/hold/route";
import { GET as inviteGet } from "@/app/api/invite/[token]/route";
import { GET as inviteVersionGet } from "@/app/api/invite/[token]/version/route";
import {
  GET as approvalsGet,
  POST as approvalsPost,
} from "@/app/api/events/[id]/approvals/route";
import { PATCH as patchEvent } from "@/app/api/events/[id]/route";

await useTempDb();

async function approvalEvent(name: string) {
  const event = await makeEvent(`${name} ${Date.now()}-${Math.random()}`);
  await updateEventSettings(event.id, { pickMode: "approval" });
  expect((await getEvent(event.id))?.pickMode).toBe("approval");
  return event;
}

/** Seats grouped by table label, so tests can pick two tables. */
async function seatsByTable(eventId: string) {
  const byTable = new Map<string, SeatView[]>();
  for (const s of await listSeats(eventId)) {
    const arr = byTable.get(s.tableLabel) ?? [];
    arr.push(s);
    byTable.set(s.tableLabel, arr);
  }
  return [...byTable.entries()];
}

function holdReq(method: string, token: string, body?: unknown) {
  return new NextRequest(new URL(`http://localhost/api/invite/${token}/hold`), {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function approvalsReq(
  method: string,
  eventId: string,
  secret: string | null,
  body?: unknown,
) {
  const url = `http://localhost/api/events/${eventId}/approvals${secret ? `?host=${secret}` : ""}`;
  return new NextRequest(new URL(url), {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("control dial UI proof (§c.6)", () => {
  it("approval → request → second guest refused (soft-held) → bulk approve-clean → first guest holds it", async () => {
    const event = await approvalEvent("Proof");
    const [dana, omar] = await saveGuests(event.id, [
      { name: "Dana", partySize: 1 },
      { name: "Omar", partySize: 1 },
    ]);
    const seat = (await listSeats(event.id))[0];
    const req = await createHoldRequest(dana.id, seat.id);
    expect(req.status).toBe("pending");
    // The seat is soft-held while it waits: the second guest cannot
    // take it — their request for the same seat is refused at once.
    await expect(createHoldRequest(omar.id, seat.id)).rejects.toThrow(BookingError);
    try {
      await createHoldRequest(omar.id, seat.id);
      expect.unreachable();
    } catch (err) {
      expect((err as BookingError).code).toBe("SEAT_HELD");
    }
    const bulk = await decideBulk(event.id, "approve-clean");
    expect(bulk).toEqual({ approved: 1, declined: 0, blocked: 0, leftPending: 0 });
    const held = (await listSeats(event.id)).find((s) => s.id === seat.id)!;
    expect(held.status).toBe("HELD");
    expect(held.heldByGuestId).toBe(dana.id);
    expect((await getHoldRequest(event.id, req.id))?.status).toBe("approved");
    expect(await listHoldRequests(event.id, "pending")).toHaveLength(0);
  });

  it("a request whose seat was taken meanwhile is declined with a reason, visible via the requests fingerprint", async () => {
    const event = await approvalEvent("Taken");
    const [dana, omar, sara] = await saveGuests(event.id, [
      { name: "Dana", partySize: 1 },
      { name: "Omar", partySize: 1 },
      { name: "Sara", partySize: 1 },
    ]);
    const [[, tableA], [, tableB]] = await seatsByTable(event.id);
    const req = await createHoldRequest(dana.id, tableA[0].id);
    // The host seats someone else at that seat before deciding.
    await assignSeatToGuest(event.id, omar.id, tableA[0].id);
    const before = await requestsVersion(event.id);
    const bulk = await decideBulk(event.id, "approve-clean");
    expect(bulk.approved).toBe(0);
    expect(bulk.declined).toBe(1);
    const decided = (await getHoldRequest(event.id, req.id))!;
    expect(decided.status).toBe("denied");
    expect(decided.reason).toMatch(/taken|Seat/i);
    // The denial changed NO seat, so the hall version does not move —
    // but the requests fingerprint does, so the waiting guest's 3s
    // poller re-fetches and learns of the denial within one cycle.
    expect(await requestsVersion(event.id)).not.toBe(before);
    // The guest's own view carries the denial + reason, and nothing
    // of anyone else's.
    const own = await listHoldRequestsForGuest(event.id, dana.id);
    expect(own).toHaveLength(1);
    expect(own[0].status).toBe("denied");
    expect(own[0].reason).toBe(decided.reason);
    expect(await listHoldRequestsForGuest(event.id, sara.id)).toHaveLength(0);
    // A single decline with a host-written reason stores it too.
    const req2 = await createHoldRequest(sara.id, tableB[0].id);
    const declined = await decideHoldRequest(event.id, req2.id, false, "That table is reserved for another group");
    expect(declined.request.status).toBe("denied");
    expect(declined.request.reason).toBe("That table is reserved for another group");
    // The declined guest picks another seat — their invitation is
    // still open.
    const req3 = await createHoldRequest(sara.id, tableB[1].id);
    expect(req3.status).toBe("pending");
  });

  it("switch back to Instant with a pending queue → disposition empties the queue", async () => {
    const event = await approvalEvent("SwitchBack");
    const [dana, omar] = await saveGuests(event.id, [
      { name: "Dana", partySize: 1 },
      { name: "Omar", partySize: 1 },
    ]);
    const seats = await listSeats(event.id);
    await createHoldRequest(dana.id, seats[0].id);
    await createHoldRequest(omar.id, seats[1].id);
    expect(await listHoldRequests(event.id, "pending")).toHaveLength(2);
    await updateEventSettings(event.id, { pickMode: "instant" });
    expect((await getEvent(event.id))?.pickMode).toBe("instant");
    // The Settings disposition for "approve the clean ones now,
    // decline the rest": approve-clean, then decline-all the rest.
    const clean = await decideBulk(event.id, "approve-clean");
    expect(clean.approved).toBe(2);
    expect(clean.leftPending).toBe(0);
    // And a queue with flagged leftovers empties the same way:
    const [sara] = await saveGuests(event.id, [{ name: "Sara", partySize: 1 }]);
    await updateEventSettings(event.id, { pickMode: "approval" });
    await createHoldRequest(sara.id, seats[2].id);
    await updateEventSettings(event.id, { pickMode: "instant" });
    const declined = await decideBulk(event.id, "decline-all", "The dinner is now instant — please pick your seat again");
    expect(declined.declined).toBe(1);
    expect(await listHoldRequests(event.id, "pending")).toHaveLength(0);
  });

  it("hold route answers 202 HOLD_PENDING; invite GET shows the soft-held seat and the guest's own request; version carries the fingerprint", async () => {
    const event = await approvalEvent("Route202");
    const [dana] = await saveGuests(event.id, [{ name: "Dana", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0];
    const res = await holdRoute(
      await holdReq("POST", dana.token!, { seatId: seat.id }),
      { params: Promise.resolve({ token: dana.token! }) },
    );
    expect(res.status).toBe(202);
    const body = await res.json();
    expect(body.code).toBe("HOLD_PENDING");
    expect(body.requestId).toBeTruthy();
    expect(body.request.tableLabel).toBe(seat.tableLabel);
    expect(body.request.seatLabel).toBe(seat.label);
    // The guest view shows the requested seat as held (presentation
    // overlay — the row itself stays FREE) and the guest's own
    // pending request, and nothing else's.
    const invite = await inviteGet(
      new NextRequest(new URL(`http://localhost/api/invite/${dana.token}`)),
      { params: Promise.resolve({ token: dana.token! }) },
    );
    expect(invite.status).toBe(200);
    const payload = await invite.json();
    const shown = payload.seats.find((s: { id: string }) => s.id === seat.id);
    expect(shown.status).toBe("HELD");
    expect(payload.holdRequests).toHaveLength(1);
    expect(payload.holdRequests[0].status).toBe("pending");
    // The version fingerprint is present, and it moves on decision.
    const v1 = await inviteVersionGet(
      new NextRequest(new URL(`http://localhost/api/invite/${dana.token}/version`)),
      { params: Promise.resolve({ token: dana.token! }) },
    );
    const v1body = await v1.json();
    expect(typeof v1body.requestsVersion).toBe("string");
    await decideHoldRequest(event.id, body.requestId, false, "No longer available");
    const v2 = await inviteVersionGet(
      new NextRequest(new URL(`http://localhost/api/invite/${dana.token}/version`)),
      { params: Promise.resolve({ token: dana.token! }) },
    );
    const v2body = await v2.json();
    expect(v2body.requestsVersion).not.toBe(v1body.requestsVersion);
    // After the denial the invite GET carries the denied request, so
    // the waiting screen can show the decline copy + reason.
    const invite2 = await inviteGet(
      new NextRequest(new URL(`http://localhost/api/invite/${dana.token}`)),
      { params: Promise.resolve({ token: dana.token! }) },
    );
    const payload2 = await invite2.json();
    expect(payload2.holdRequests[0].status).toBe("denied");
    expect(payload2.holdRequests[0].reason).toBe("No longer available");
  });

  it("deadline sweep denies pending requests after the numbers deadline", async () => {
    const event = await approvalEvent("Sweep");
    const [dana] = await saveGuests(event.id, [{ name: "Dana", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0];
    const req = await createHoldRequest(dana.id, seat.id);
    expect(await sweepDeadlineRequests(event.id)).toBe(0);
    await updateEventSettings(event.id, {
      numbersDeadline: new Date(Date.now() - 60_000).toISOString(),
    });
    expect(await sweepDeadlineRequests(event.id)).toBe(1);
    const decided = (await getHoldRequest(event.id, req.id))!;
    expect(decided.status).toBe("denied");
    expect(decided.reason).toBe("numbers deadline passed");
    expect(await listHoldRequests(event.id, "pending")).toHaveLength(0);
    expect(await sweepDeadlineRequests(event.id)).toBe(0);
  });

  it("auto-approve-clean approves a clean pick at once and leaves a flagged pick waiting", async () => {
    const event = await approvalEvent("AutoClean");
    await updateEventSettings(event.id, { autoApproveClean: true });
    expect((await getEvent(event.id))?.autoApproveClean).toBe(true);
    const [dana, omar, sara] = await saveGuests(event.id, [
      { name: "Dana", partySize: 1 },
      { name: "Omar", partySize: 1 },
      { name: "Sara", partySize: 1 },
    ]);
    const [[, tableA], [, tableB]] = await seatsByTable(event.id);
    // A clean pick is approved at creation — the guest never waits.
    const clean = await createHoldRequest(dana.id, tableA[0].id);
    expect(clean.status).toBe("approved");
    expect(clean.holdExpiresAt).toBeTruthy();
    expect((await listSeats(event.id)).find((s) => s.id === tableA[0].id)?.status).toBe("HELD");
    // A soft-flagged pick waits: Omar must sit with Sara, who is
    // booked at table A, so Omar's pick at table B bends the rule.
    await assignSeatToGuest(event.id, sara.id, tableA[1].id);
    await addSeatingRule(event.id, "must_together", omar.id, sara.id);
    const flagged = await createHoldRequest(omar.id, tableB[0].id);
    expect(flagged.status).toBe("pending");
    expect((await flagHoldRequest(event.id, omar.id, tableB[0].id)).soft).toBe(true);
    expect(await listHoldRequests(event.id, "pending")).toHaveLength(1);
  });

  it("bulk approve-clean leaves flagged requests; approve-all approves soft ones but declines hard-blocked ones", async () => {
    const event = await approvalEvent("BulkFlags");
    const [dana, omar, sara, layla] = await saveGuests(event.id, [
      { name: "Dana", partySize: 1 },
      { name: "Omar", partySize: 1 },
      { name: "Sara", partySize: 1 },
      { name: "Layla", partySize: 1 },
    ]);
    const [[, tableA], [, tableB]] = await seatsByTable(event.id);
    // Dana requests table A; then Omar — kept apart from Dana — is
    // booked at table A by the host, so Dana's request is hard-blocked.
    const danaReq = await createHoldRequest(dana.id, tableA[0].id);
    await addKeepApart(event.id, dana.id, omar.id);
    await assignSeatToGuest(event.id, omar.id, tableA[1].id);
    expect((await flagHoldRequest(event.id, dana.id, tableA[0].id)).hard).toBe(true);
    // Sara's pick at table B is soft-flagged (must sit with Layla,
    // booked at table A).
    await assignSeatToGuest(event.id, layla.id, tableA[2].id);
    await addSeatingRule(event.id, "must_together", sara.id, layla.id);
    const saraReq = await createHoldRequest(sara.id, tableB[0].id);
    expect((await flagHoldRequest(event.id, sara.id, tableB[0].id)).soft).toBe(true);
    const clean = await decideBulk(event.id, "approve-clean");
    expect(clean.approved).toBe(0);
    expect(clean.leftPending).toBe(2);
    const all = await decideBulk(event.id, "approve-all");
    expect(all.approved).toBe(1);
    expect(all.declined).toBe(1);
    expect(all.blocked).toBe(1);
    expect(all.leftPending).toBe(0);
    expect((await getHoldRequest(event.id, saraReq.id))?.status).toBe("approved");
    expect((await getHoldRequest(event.id, danaReq.id))?.status).toBe("denied");
    expect((await getHoldRequest(event.id, danaReq.id))?.reason).toMatch(/apart/i);
  });

  it("approvals route: bulk decide is host-gated and reports counts; single decide stores the reason", async () => {
    const event = await approvalEvent("RouteBulk");
    const secret = (await provisionHostSecret(event.id))!;
    const [dana, omar] = await saveGuests(event.id, [
      { name: "Dana", partySize: 1 },
      { name: "Omar", partySize: 1 },
    ]);
    const seats = await listSeats(event.id);
    const req1 = await createHoldRequest(dana.id, seats[0].id);
    await createHoldRequest(omar.id, seats[1].id);
    // No host secret → 403, on both shapes.
    const noHost = await approvalsPost(
      await approvalsReq("POST", event.id, null, { bulk: "approve-clean" }),
      { params: Promise.resolve({ id: event.id }) },
    );
    expect(noHost.status).toBe(403);
    // Bulk approve-clean with the host secret.
    const bulkRes = await approvalsPost(
      await approvalsReq("POST", event.id, secret, { bulk: "approve-clean" }),
      { params: Promise.resolve({ id: event.id }) },
    );
    expect(bulkRes.status).toBe(200);
    const bulkBody = await bulkRes.json();
    expect(bulkBody.approved).toBe(2);
    expect(bulkBody.leftPending).toBe(0);
    // The GET carries the flags shape the queue renders.
    const getRes = await approvalsGet(
      await approvalsReq("GET", event.id, secret),
      { params: Promise.resolve({ id: event.id }) },
    );
    expect(getRes.status).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.pickMode).toBe("approval");
    expect(getBody.holdRequests).toHaveLength(0);
    // Single decide with a reason stores it on the request.
    const [sara] = await saveGuests(event.id, [{ name: "Sara", partySize: 1 }]);
    const req2 = await createHoldRequest(sara.id, seats[2].id);
    const single = await approvalsPost(
      await approvalsReq("POST", event.id, secret, {
        requestId: req2.id,
        approve: false,
        reason: "That table is reserved for another group",
      }),
      { params: Promise.resolve({ id: event.id }) },
    );
    expect(single.status).toBe(200);
    expect((await getHoldRequest(event.id, req2.id))?.reason).toBe(
      "That table is reserved for another group",
    );
    expect(req1.id).toBeTruthy();
  });
});

describe("deadline disposition — auto-approve-clean at the numbers deadline (feature #3)", () => {
  function patchSettingsReq(eventId: string, secret: string | null, body?: unknown) {
    const url = `http://localhost/api/events/${eventId}${secret ? `?host=${secret}` : ""}`;
    return new NextRequest(new URL(url), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  const eventParams = (id: string) => ({ params: Promise.resolve({ id }) });

  /** Move the numbers deadline into the past, so the sweep fires. */
  async function freezeNumbers(eventId: string) {
    await updateEventSettings(eventId, {
      numbersDeadline: new Date(Date.now() - 60_000).toISOString(),
    });
  }

  it("fresh events read decline; PATCH persists the disposition + autoApproveClean (the v2.28 zod-strip fix); bad values 400; no host 403", async () => {
    const event = await approvalEvent("DispositionRoute");
    expect((await getEvent(event.id))?.deadlineDisposition).toBe("decline");
    expect((await getEvent(event.id))?.autoApproveClean).toBe(false);
    const secret = (await provisionHostSecret(event.id))!;
    const ok = await patchEvent(
      await patchSettingsReq(event.id, secret, {
        deadlineDisposition: "approve-clean",
        autoApproveClean: true,
      }),
      eventParams(event.id),
    );
    expect(ok.status).toBe(200);
    expect((await getEvent(event.id))?.deadlineDisposition).toBe("approve-clean");
    // v2.28: SettingsForm sent autoApproveClean, but settingsSchema
    // had no such field, so zod stripped it and the checkbox never
    // persisted. The route now keeps it.
    expect((await getEvent(event.id))?.autoApproveClean).toBe(true);
    const bad = await patchEvent(
      await patchSettingsReq(event.id, secret, { deadlineDisposition: "sometimes" }),
      eventParams(event.id),
    );
    expect(bad.status).toBe(400);
    expect((await getEvent(event.id))?.deadlineDisposition).toBe("approve-clean");
    const nobody = await patchEvent(
      await patchSettingsReq(event.id, null, { deadlineDisposition: "decline" }),
      eventParams(event.id),
    );
    expect(nobody.status).toBe(403);
    expect((await getEvent(event.id))?.deadlineDisposition).toBe("approve-clean");
  });

  it("approve-clean at the deadline: clean approved (and confirmable after the deadline), flagged declined with reasons, host decisions stand, re-run is a no-op", async () => {
    const event = await approvalEvent("SweepClean");
    await updateEventSettings(event.id, { deadlineDisposition: "approve-clean" });
    const [dana, omar, sara, layla, noor, hassan] = await saveGuests(event.id, [
      { name: "Dana", partySize: 1 },
      { name: "Omar", partySize: 1 },
      { name: "Sara", partySize: 1 },
      { name: "Layla", partySize: 1 },
      { name: "Noor", partySize: 1 },
      { name: "Hassan", partySize: 1 },
    ]);
    const [[, tableA], [, tableB]] = await seatsByTable(event.id);
    // Clean: Dana requests table A — nothing about her breaks a rule.
    const danaReq = await createHoldRequest(dana.id, tableA[0].id);
    // Hard: Omar requests table A; keep-apart + the host books Sara
    // at table A afterwards, so Omar's pick is hard-blocked.
    const omarReq = await createHoldRequest(omar.id, tableA[1].id);
    await addKeepApart(event.id, omar.id, sara.id);
    await assignSeatToGuest(event.id, sara.id, tableA[2].id);
    expect((await flagHoldRequest(event.id, omar.id, tableA[1].id)).hard).toBe(true);
    // Soft: Layla must sit with Sara (booked at table A) but picked
    // table B — the pick bends a rule the host stated.
    await addSeatingRule(event.id, "must_together", layla.id, sara.id);
    const laylaReq = await createHoldRequest(layla.id, tableB[0].id);
    expect((await flagHoldRequest(event.id, layla.id, tableB[0].id)).soft).toBe(true);
    // Host-decided BEFORE the deadline: Noor denied with the host's
    // reason, Hassan approved with a real hold.
    const noorReq = await createHoldRequest(noor.id, tableB[1].id);
    await decideHoldRequest(event.id, noorReq.id, false, "Host said no");
    const hassanReq = await createHoldRequest(hassan.id, tableB[2].id);
    await decideHoldRequest(event.id, hassanReq.id, true);
    await freezeNumbers(event.id);
    // Only the three still-pending requests are settled.
    expect(await sweepDeadlineRequests(event.id)).toBe(3);
    // Clean approved with a real hold — and the guest can still
    // confirm it after the deadline (confirm has no freeze gate;
    // the freeze blocks seat/meal CHANGES, not confirming a hold).
    expect((await getHoldRequest(event.id, danaReq.id))?.status).toBe("approved");
    expect((await listSeats(event.id)).find((s) => s.id === tableA[0].id)?.status).toBe("HELD");
    await confirmBooking(dana.id, "Vegetarian dish", null);
    expect((await getGuestById(dana.id))?.status).toBe("CONFIRMED");
    // Flagged declined with reasons, holding nothing.
    const omarDecided = await getHoldRequest(event.id, omarReq.id);
    expect(omarDecided?.status).toBe("denied");
    expect(omarDecided?.reason).toMatch(/apart/i);
    const laylaDecided = await getHoldRequest(event.id, laylaReq.id);
    expect(laylaDecided?.status).toBe("denied");
    expect(laylaDecided?.reason).toBeTruthy();
    // The host's earlier decisions stand, exactly as decided.
    const noorDecided = await getHoldRequest(event.id, noorReq.id);
    expect(noorDecided?.status).toBe("denied");
    expect(noorDecided?.reason).toBe("Host said no");
    expect((await getHoldRequest(event.id, hassanReq.id))?.status).toBe("approved");
    expect((await listSeats(event.id)).find((s) => s.id === tableB[2].id)?.status).toBe("HELD");
    expect((await listSeats(event.id)).find((s) => s.id === tableB[2].id)?.heldByGuestId).toBe(hassan.id);
    expect(await listHoldRequests(event.id, "pending")).toHaveLength(0);
    expect(await sweepDeadlineRequests(event.id)).toBe(0);
  });

  it("default disposition still declines every pending request at the deadline", async () => {
    const event = await approvalEvent("SweepDecline");
    expect((await getEvent(event.id))?.deadlineDisposition).toBe("decline");
    const [dana, omar] = await saveGuests(event.id, [
      { name: "Dana", partySize: 1 },
      { name: "Omar", partySize: 1 },
    ]);
    const seats = await listSeats(event.id);
    const reqA = await createHoldRequest(dana.id, seats[0].id);
    const reqB = await createHoldRequest(omar.id, seats[1].id);
    await freezeNumbers(event.id);
    expect(await sweepDeadlineRequests(event.id)).toBe(2);
    for (const req of [reqA, reqB]) {
      const decided = await getHoldRequest(event.id, req.id);
      expect(decided?.status).toBe("denied");
      expect(decided?.reason).toBe("numbers deadline passed");
    }
    expect(await sweepDeadlineRequests(event.id)).toBe(0);
  });

  it("a guest who declines after asking is never auto-approved", async () => {
    const event = await approvalEvent("SweepDeclined");
    await updateEventSettings(event.id, { deadlineDisposition: "approve-clean" });
    const [dana] = await saveGuests(event.id, [{ name: "Dana", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0];
    const req = await createHoldRequest(dana.id, seat.id);
    await declineInvitation(dana.id);
    expect((await getGuestById(dana.id))?.status).toBe("DECLINED");
    await freezeNumbers(event.id);
    expect(await sweepDeadlineRequests(event.id)).toBe(1);
    const decided = await getHoldRequest(event.id, req.id);
    expect(decided?.status).toBe("denied");
    expect(decided?.reason).toMatch(/declined/i);
    expect((await listSeats(event.id)).find((s) => s.id === seat.id)?.status).toBe("FREE");
  });

  it("a seat taken meanwhile is declined with a reason and never blocks the next request", async () => {
    const event = await approvalEvent("SweepTaken");
    await updateEventSettings(event.id, { deadlineDisposition: "approve-clean" });
    const [dana, omar, sara] = await saveGuests(event.id, [
      { name: "Dana", partySize: 1 },
      { name: "Omar", partySize: 1 },
      { name: "Sara", partySize: 1 },
    ]);
    const [[, tableA], [, tableB]] = await seatsByTable(event.id);
    const danaReq = await createHoldRequest(dana.id, tableA[0].id);
    const omarReq = await createHoldRequest(omar.id, tableB[0].id);
    // The host seats Sara at Dana's requested seat after the request.
    await assignSeatToGuest(event.id, sara.id, tableA[0].id);
    await freezeNumbers(event.id);
    expect(await sweepDeadlineRequests(event.id)).toBe(2);
    const danaDecided = await getHoldRequest(event.id, danaReq.id);
    expect(danaDecided?.status).toBe("denied");
    expect(danaDecided?.reason).toBeTruthy();
    expect((await getHoldRequest(event.id, omarReq.id))?.status).toBe("approved");
    expect((await listSeats(event.id)).find((s) => s.id === tableB[0].id)?.status).toBe("HELD");
  });

  it("a rule added after the request still blocks it at sweep time", async () => {
    const event = await approvalEvent("SweepLateRule");
    await updateEventSettings(event.id, { deadlineDisposition: "approve-clean" });
    const [dana, sara] = await saveGuests(event.id, [
      { name: "Dana", partySize: 1 },
      { name: "Sara", partySize: 1 },
    ]);
    const [[, tableA], [, tableB]] = await seatsByTable(event.id);
    const req = await createHoldRequest(dana.id, tableB[0].id);
    expect((await flagHoldRequest(event.id, dana.id, tableB[0].id)).soft).toBe(false);
    await assignSeatToGuest(event.id, sara.id, tableA[0].id);
    await addSeatingRule(event.id, "must_together", dana.id, sara.id);
    expect((await flagHoldRequest(event.id, dana.id, tableB[0].id)).soft).toBe(true);
    await freezeNumbers(event.id);
    expect(await sweepDeadlineRequests(event.id)).toBe(1);
    expect((await getHoldRequest(event.id, req.id))?.status).toBe("denied");
  });

  it("no numbers deadline, no sweep — even with approve-clean on", async () => {
    const event = await approvalEvent("SweepNoDeadline");
    await updateEventSettings(event.id, { deadlineDisposition: "approve-clean" });
    const [dana] = await saveGuests(event.id, [{ name: "Dana", partySize: 1 }]);
    const req = await createHoldRequest(dana.id, (await listSeats(event.id))[0].id);
    expect(await sweepDeadlineRequests(event.id)).toBe(0);
    expect((await getHoldRequest(event.id, req.id))?.status).toBe("pending");
  });
});
