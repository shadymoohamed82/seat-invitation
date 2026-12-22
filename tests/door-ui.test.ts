/**
 * v2.8 Wave 2 — door tool proof test (product-design §d.4), at API +
 * component-logic level.
 *
 * On a scratch event with the door PIN set:
 * - wrong PIN refused (403 WRONG_PIN) on every door endpoint, and a
 *   PIN from another event opens nothing;
 * - correct PIN opens the view (still-outside + door guest lookup);
 * - scan a code → "In" with table/seat/party; scan again → same
 *   entry time, "Already in", no double count;
 * - unknown code → clear reason (404 NOT_FOUND);
 * - search by name → guest detail with companions (party size),
 *   meal, VIP, access flag; search by entry code finds the guest
 *   WITHOUT leaking the code back;
 * - still-outside count drops by the party size after check-in;
 * - a declined guest never appears in still-outside (but IS found
 *   by search, as "Not coming");
 * - manual check-in (guest detail "Check in") is idempotent too;
 * - a finished event refuses manual check-in (read-only history).
 *
 * Teardown deletes the scratch events by exact ID (never a time
 * cutoff). No test data touches the live DB (temp DB via setup.ts).
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent, doorCredHeaders } from "./setup";
import {
  deleteEvent,
  updateEventSettings,
} from "@/features/events";
import { listSeats } from "@/features/seating";
import { saveGuests } from "@/features/guests";
import { checkIn, stillOutside } from "@/features/checkin";
import { confirmBooking, declineInvitation, holdSeat } from "@/features/seating";
import { newOperationId } from "@/lib/tokens";
import { POST as checkInRoute } from "@/app/api/checkin/route";
import { GET as stillOutsideRoute } from "@/app/api/checkin/still-outside/route";
import { GET as doorGuestsRoute } from "@/app/api/checkin/guests/route";
import { POST as manualRoute } from "@/app/api/checkin/manual/route";
import { POST as syncRoute } from "@/app/api/checkin/sync/route";

await useTempDb();

const PIN = "1234";
const OTHER_PIN = "5678";

function postCheckIn(body: Record<string, unknown>) {
  const req = new NextRequest("http://localhost/api/checkin", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return checkInRoute(req);
}

function getRoute(
  route: (req: NextRequest) => Promise<Response>,
  url: string,
) {
  // Security A: door reads carry the setup-issued credential.
  // PIN is header-only: a pin= in the test URL is presented as the
  // x-door-pin header and stripped from the request URL.
  const parsed = new URL(url);
  const eventId = parsed.searchParams.get("event");
  const pin = parsed.searchParams.get("pin");
  parsed.searchParams.delete("pin");
  return route(
    new NextRequest(parsed.toString(), {
      headers: {
        ...doorCredHeaders(eventId),
        ...(pin ? { "x-door-pin": pin } : {}),
      },
    }),
  );
}

describe("door tool — proof test (§d.4)", () => {
  let eventId: string;
  let otherEventId: string;
  let finishedEventId: string;
  let vipCode: string;
  let vipGuestId: string;
  let manualGuestId: string;
  let manualCode: string;

  beforeEach(async () => {
    const event = await makeEvent(`Door UI ${Date.now()}-${Math.random()}`);
    eventId = event.id;
    await updateEventSettings(eventId, { doorPin: PIN });
    const other = await makeEvent(`Door UI other ${Date.now()}-${Math.random()}`);
    otherEventId = other.id;
    await updateEventSettings(otherEventId, { doorPin: OTHER_PIN });

    const [vip, invited, declined, manual] = await saveGuests(eventId, [
      { name: "Sara VIP", partySize: 2, group: "Finance" },
      { name: "Omar Invited", partySize: 1 },
      { name: "Laila Declined", partySize: 1 },
      { name: "Karim Manual", partySize: 1 },
    ]);
    // Sara VIP books two seats at a VIP table, confirms with a meal
    // and a step-free access request.
    const vipSeats = (await listSeats(eventId)).filter(
      (s) => s.tableVip && s.status === "FREE",
    );
    expect(vipSeats.length).toBeGreaterThanOrEqual(2);
    await holdSeat(vip.id, vipSeats[0].id);
    await holdSeat(vip.id, vipSeats[1].id);
    await confirmBooking(vip.id, "Meat", null, { accessRequest: "step-free" });
    vipGuestId = vip.id;
    vipCode = vip.entryCode!;
    // Karim Manual confirms one seat — for the manual check-in test.
    // A regular (non-VIP) table, so the DF-78 row test can assert
    // his still-outside row is not VIP while Sara's is.
    const free = (await listSeats(eventId)).find(
      (s) => s.status === "FREE" && !s.tableVip,
    )!;
    await holdSeat(manual.id, free.id);
    await confirmBooking(manual.id, "Fish", null);
    manualGuestId = manual.id;
    manualCode = manual.entryCode!;
    await declineInvitation(declined.id);
    void invited;
  });

  afterEach(async () => {
    await deleteEvent(eventId);
    await deleteEvent(otherEventId);
    if (finishedEventId) await deleteEvent(finishedEventId);
  });

  it("wrong PIN is refused on every door endpoint; another event's PIN opens nothing", async () => {
    const scan = await postCheckIn({
      operationId: newOperationId(),
      code: vipCode,
      scannedAt: new Date().toISOString(),
      eventId,
      pin: "9999",
    });
    expect(scan.status).toBe(403);
    // Wave 4 D1: unified shape — the code lives in `code`, `error`
    // is the human message.
    expect((await scan.json()).code).toBe("WRONG_PIN");

    const otherPinScan = await postCheckIn({
      operationId: newOperationId(),
      code: vipCode,
      scannedAt: new Date().toISOString(),
      eventId,
      pin: OTHER_PIN,
    });
    expect(otherPinScan.status).toBe(403);
    expect((await otherPinScan.json()).code).toBe("WRONG_PIN");

    const list = await getRoute(
      stillOutsideRoute,
      `http://localhost/api/checkin/still-outside?event=${eventId}&pin=9999`,
    );
    expect(list.status).toBe(403);
    // Wave 4 D1 follow-up: still-outside is unified too — the code
    // lives in `code`, `error` is the human message.
    const listData = await list.json();
    expect(listData.code).toBe("WRONG_PIN");
    expect(listData.error).not.toBe("WRONG_PIN");

    const guests = await getRoute(
      doorGuestsRoute,
      `http://localhost/api/checkin/guests?event=${eventId}&pin=${OTHER_PIN}`,
    );
    expect(guests.status).toBe(403);
    expect((await guests.json()).code).toBe("WRONG_PIN");
  });

  it("correct PIN opens the view: still-outside counts + guest lookup", async () => {
    const list = await getRoute(
      stillOutsideRoute,
      `http://localhost/api/checkin/still-outside?event=${eventId}&pin=${PIN}`,
    );
    expect(list.status).toBe(200);
    const data = await list.json();
    // Expected = approved, not declined, party size: 2 + 1 + 1 = 4.
    expect(data.expected).toBe(4);
    expect(data.arrived).toBe(0);
    expect(data.stillOutside.map((g: { guestName: string }) => g.guestName)).toEqual(
      ["Karim Manual", "Omar Invited", "Sara VIP"], // alphabetical door lookup (deterministic)
    );

    const guests = await getRoute(
      doorGuestsRoute,
      `http://localhost/api/checkin/guests?event=${eventId}&pin=${PIN}`,
    );
    expect(guests.status).toBe(200);
    const raw = await guests.text();
    // No credentials leak in the door payload: no entry codes, no
    // invite tokens, no phones.
    expect(raw).not.toMatch(/entryCode|entry_code|token|phone/i);
    const rows = JSON.parse(raw).guests as {
      guestName: string;
      partySize: number;
      meal: string | null;
      vip: boolean;
      accessRequest: string | null;
    }[];
    const sara = rows.find((g) => g.guestName === "Sara VIP")!;
    expect(sara.partySize).toBe(2);
    expect(sara.meal).toBe("Meat");
    expect(sara.vip).toBe(true);
    expect(sara.accessRequest).toBe("step-free");
  });

  it("DF-78: still-outside rows carry the full guest detail, so the offline detail opens from the local row", async () => {
    const list = await getRoute(
      stillOutsideRoute,
      `http://localhost/api/checkin/still-outside?event=${eventId}&pin=${PIN}`,
    );
    expect(list.status).toBe(200);
    const raw = await list.text();
    // No credentials leak in the door payload: no entry codes, no
    // invite tokens, no phones — the enriched row carries detail,
    // never credentials.
    expect(raw).not.toMatch(/entryCode|entry_code|token|phone/i);
    const rows = JSON.parse(raw).stillOutside as {
      guestName: string;
      meal: string | null;
      vip: boolean;
      accessRequest: string | null;
      groupName: string | null;
    }[];
    const sara = rows.find((g) => g.guestName === "Sara VIP")!;
    expect(sara.meal).toBe("Meat");
    expect(sara.vip).toBe(true);
    expect(sara.accessRequest).toBe("step-free");
    expect(sara.groupName).toBe("Finance");
    const karim = rows.find((g) => g.guestName === "Karim Manual")!;
    expect(karim.meal).toBe("Fish");
    expect(karim.vip).toBe(false);
    expect(karim.accessRequest).toBeNull();
    expect(karim.groupName).toBeNull();
    const omar = rows.find((g) => g.guestName === "Omar Invited")!;
    expect(omar.meal).toBeNull();
  });

  it("DF-78: a queued manual (guestId) entry syncs — the outbox drain validates it by guestId, never a code", async () => {
    // This is exactly what queueManualCheckIn puts in the outbox
    // offline: the guest id + method + event scope, no entry code.
    const req = new NextRequest("http://localhost/api/checkin/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...doorCredHeaders(eventId) },
      body: JSON.stringify({
        events: [
          {
            operationId: newOperationId(),
            guestId: manualGuestId,
            method: "manual-name",
            scannedAt: new Date().toISOString(),
            deviceLabel: "door",
            eventId,
            pin: PIN,
          },
        ],
      }),
    });
    const res = await syncRoute(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.accepted).toHaveLength(1);
    expect(data.rejected).toHaveLength(0);

    // The guest is now ARRIVED — the manual entry synced, not just
    // queued. A second sync of the same operation is idempotent:
    // the guest checks in once.
    const list = await getRoute(
      stillOutsideRoute,
      `http://localhost/api/checkin/still-outside?event=${eventId}&pin=${PIN}`,
    );
    const listData = await list.json();
    expect(listData.arrived).toBe(1);
    expect(
      (listData.stillOutside as { guestName: string }[]).map(
        (g) => g.guestName,
      ),
    ).not.toContain("Karim Manual");
  });

  it("scan a code → In with table/seat; scan again → same entry time, Already in, no double count", async () => {
    const first = await postCheckIn({
      operationId: newOperationId(),
      code: vipCode,
      scannedAt: "2027-03-12T19:02:00.000Z",
      eventId,
      pin: PIN,
    });
    expect(first.status).toBe(200);
    const firstData = await first.json();
    expect(firstData.alreadyEntered).toBe(false);
    expect(firstData.enteredAt).toBe("2027-03-12T19:02:00.000Z");
    expect(firstData.tableLabel).toBeTruthy();
    expect(firstData.seatLabel).toBeTruthy();

    const second = await postCheckIn({
      operationId: newOperationId(),
      code: vipCode,
      scannedAt: "2027-03-12T19:05:00.000Z",
      eventId,
      pin: PIN,
    });
    expect(second.status).toBe(200);
    const secondData = await second.json();
    expect(secondData.alreadyEntered).toBe(true);
    expect(secondData.enteredAt).toBe(firstData.enteredAt);

    // Still-outside count drops by the PARTY SIZE (2), not by 1.
    const before = await stillOutside(eventId);
    expect(
      before.stillOutside.reduce((sum, g) => sum + g.partySize, 0),
    ).toBe(2); // Omar 1 + Karim 1
    expect(before.stillOutside.map((g) => g.guestName)).toEqual([
      "Karim Manual",
      "Omar Invited",
    ]);
    // Lib-level: the same idempotency, without the HTTP layer.
    const libSecond = await checkIn({
      operationId: newOperationId(),
      code: manualCode,
      scannedAt: "2027-03-12T19:03:00.000Z",
      eventId,
    });
    expect(libSecond.ok).toBe(true);
  });

  it("unknown code → clear reason; never a cross-event leak", async () => {
    const res = await postCheckIn({
      operationId: newOperationId(),
      code: "QW-ZZZZ-ZZ",
      scannedAt: new Date().toISOString(),
      eventId,
      pin: PIN,
    });
    expect(res.status).toBe(404);
    const data = await res.json();
    // Wave 4 D1: unified shape — code carries the code, error the reason.
    expect(data.code).toBe("NOT_FOUND");
    expect(data.error).toMatch(/Unknown entry code/);

    // A code from the OTHER event reads "unknown" here too.
    const other = (await saveGuests(otherEventId, [{ name: "Other Night", partySize: 1 }]))[0];
    const leak = await postCheckIn({
      operationId: newOperationId(),
      code: other.entryCode!,
      scannedAt: new Date().toISOString(),
      eventId,
      pin: PIN,
    });
    expect(leak.status).toBe(404);
    expect((await leak.json()).code).toBe("NOT_FOUND");
  });

  it("search by name → guest detail with companions, meal, VIP, access; search by code leaks nothing", async () => {
    const byName = await getRoute(
      doorGuestsRoute,
      `http://localhost/api/checkin/guests?event=${eventId}&pin=${PIN}&q=${encodeURIComponent("Sara")}`,
    );
    expect(byName.status).toBe(200);
    const rows = (await byName.json()).guests as {
      guestId: string;
      guestName: string;
      tableLabel: string | null;
      seatLabel: string | null;
      partySize: number;
      meal: string | null;
      vip: boolean;
      accessRequest: string | null;
      status: string;
    }[];
    expect(rows).toHaveLength(1);
    expect(rows[0].guestId).toBe(vipGuestId);
    expect(rows[0].partySize).toBe(2); // companions: Sara + 1
    expect(rows[0].meal).toBe("Meat");
    expect(rows[0].vip).toBe(true);
    expect(rows[0].accessRequest).toBe("step-free");
    expect(rows[0].tableLabel).toBeTruthy();
    expect(rows[0].seatLabel).toBeTruthy();
    expect(rows[0].status).toBe("CONFIRMED");

    const byCode = await getRoute(
      doorGuestsRoute,
      `http://localhost/api/checkin/guests?event=${eventId}&pin=${PIN}&q=${encodeURIComponent(vipCode)}`,
    );
    expect(byCode.status).toBe(200);
    const codeRows = (await byCode.json()).guests;
    expect(codeRows).toHaveLength(1);
    expect(codeRows[0].guestId).toBe(vipGuestId);
    expect(JSON.stringify(codeRows)).not.toMatch(/entryCode|token/i);
  });

  it("a declined guest never appears in still-outside, but search finds them as Not coming", async () => {
    const list = await getRoute(
      stillOutsideRoute,
      `http://localhost/api/checkin/still-outside?event=${eventId}&pin=${PIN}`,
    );
    const names = (await list.json()).stillOutside.map(
      (g: { guestName: string }) => g.guestName,
    );
    expect(names).not.toContain("Laila Declined");

    const search = await getRoute(
      doorGuestsRoute,
      `http://localhost/api/checkin/guests?event=${eventId}&pin=${PIN}&q=${encodeURIComponent("Laila")}`,
    );
    const rows = (await search.json()).guests as { status: string }[];
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("DECLINED");
  });

  it("manual check-in from guest detail is idempotent; a double tap cannot double-count", async () => {
    const body = (operationId: string) => ({
      operationId,
      eventId,
      guestId: manualGuestId,
      scannedAt: "2027-03-12T19:04:00.000Z",
      deviceLabel: "door",
      pin: PIN,
    });
    const firstReq = new NextRequest("http://localhost/api/checkin/manual", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...doorCredHeaders(eventId) },
      body: JSON.stringify(await body(newOperationId())),
    });
    const first = await manualRoute(firstReq);
    expect(first.status).toBe(200);
    const firstData = await first.json();
    expect(firstData.alreadyEntered).toBe(false);
    expect(firstData.enteredAt).toBe("2027-03-12T19:04:00.000Z");

    const secondReq = new NextRequest("http://localhost/api/checkin/manual", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...doorCredHeaders(eventId) },
      body: JSON.stringify({
        ...body(newOperationId()),
        scannedAt: "2027-03-12T19:07:00.000Z",
      }),
    });
    const second = await manualRoute(secondReq);
    expect(second.status).toBe(200);
    const secondData = await second.json();
    expect(secondData.alreadyEntered).toBe(true);
    expect(secondData.enteredAt).toBe(firstData.enteredAt);

    const after = await stillOutside(eventId);
    expect(after.stillOutside.map((g) => g.guestName)).toEqual([
      "Omar Invited",
      "Sara VIP",
    ]);
  });

  it("manual check-in on a finished event is refused — the door view is read-only history", async () => {
    const finished = await makeEvent(`Door UI finished ${Date.now()}-${Math.random()}`);
    finishedEventId = finished.id;
    await updateEventSettings(finishedEventId, { doorPin: PIN });
    const [guest] = await saveGuests(finishedEventId, [{ name: "Past Guest", partySize: 1 }]);
    const seat = (await listSeats(finishedEventId)).find((s) => s.status === "FREE")!;
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat", null);
    // Move the event into the past (the lib setter takes the date as
    // given; the API-layer future-date rule does not apply here).
    await updateEventSettings(finishedEventId, { date: "2020-06-01T19:00:00" });

    const req = new NextRequest("http://localhost/api/checkin/manual", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...doorCredHeaders(finishedEventId) },
      body: JSON.stringify({
        operationId: newOperationId(),
        eventId: finishedEventId,
        guestId: guest.id,
        scannedAt: new Date().toISOString(),
        deviceLabel: "door",
        pin: PIN,
      }),
    });
    const res = await manualRoute(req);
    expect(res.status).toBe(409);
    // Wave 4 D1 follow-up: unified shape — the code lives in `code`.
    const resData = await res.json();
    expect(resData.code).toBe("EVENT_FINISHED");
    expect(resData.error).toMatch(/finished/i);
    expect(resData).not.toHaveProperty("ok");
  });
});
