/**
 * Door mode — proof tests (full-team round, Phase 2, design-door-mode).
 *
 * The wedding / open-event case is the canonical name-list run:
 * a groom sends invitation links, whoever comes comes, no strict
 * door. These tests prove the whole flow at service + API level:
 *
 * - §1: doorMode field, default 'qr', public payload (guest invite
 *   AND event payload both carry it), create with 'name-list'.
 * - §7: mode change before the first check-in (both ways, codes
 *   unchanged, audit row), mid-night lock after it (409
 *   DOOR_MODE_LOCKED, nothing persisted, same-mode write still OK).
 * - §5: the method is recorded per path (qr / typed-code /
 *   manual-name / manual-host-confirmed), visible on listGuests and
 *   in the breakdown; pre-column rows read as unknown, never guessed.
 * - §4: guest-id outbox entries — offline manual check-in drains
 *   exactly once, a re-drain is alreadyEntered, a guest removed or
 *   declined before sync is permanently rejected; malformed entries
 *   are refused (exactly one of code/guestId, guestId needs eventId).
 * - Edge cases (the execution bar): same-name pair (both found, with
 *   distinct table·seat + group, and the right one — only the right
 *   one — checks in), a declined guest at the door (409, no row),
 *   cross-event guestId (same "unknown code", no leak), a guest whose
 *   link is opened after the mode flipped (payload follows the flip,
 *   code unchanged), duplicate copies the mode (not the bookings).
 *
 * Teardown deletes scratch events by exact ID (never a time cutoff).
 * No test data touches the live DB (temp DB via setup.ts).
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent, doorCredHeaders, withDoorCreds } from "./setup";
import { getDb, row } from "@/lib/db";
import { createEvent, createEventWithHostSecret, deleteEvent, DOOR_MODE_LOCKED_MESSAGE, getEvent, hasDoorCheckins, updateEventSettings } from "@/features/events";
import { publicEvent } from "@/lib/shared/event-row";
import { listSeats } from "@/features/seating";
import { listAudit } from "@/lib/audit";
import { checkIn, checkinMethodBreakdown, checkinMethodsForEvent, syncCheckIns } from "@/features/checkin";
import { confirmBooking, declineInvitation, holdSeat } from "@/features/seating";
import { duplicateEvent } from "@/features/events";
import { listGuests, removeGuest, saveGuests } from "@/features/guests";
import { newOperationId } from "@/lib/tokens";
import { POST as checkInRoute } from "@/app/api/checkin/route";
import { POST as manualRoute } from "@/app/api/checkin/manual/route";
import { POST as syncRoute } from "@/app/api/checkin/sync/route";
import { GET as doorGuestsRoute } from "@/app/api/checkin/guests/route";
import { GET as inviteRoute } from "@/app/api/invite/[token]/route";
import { PATCH as patchEventRoute } from "@/app/api/events/[id]/route";

await useTempDb();

function postJson(route: (req: NextRequest) => Promise<Response>, url: string, body: Record<string, unknown>) {
  // Security A: door calls carry the setup-issued credential.
  if (Array.isArray(body.events)) withDoorCreds(body as { events: Record<string, unknown>[] });
  return route(
    new NextRequest(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...doorCredHeaders(body.eventId as string) },
      body: JSON.stringify(body),
    }),
  );
}

function patchJson(url: string, body: Record<string, unknown>, hostSecret: string) {
  return patchEventRoute(
    new NextRequest(`${url}?host=${encodeURIComponent(hostSecret)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: url.split("/").pop()! }) },
  );
}

async function confirmedGuest(eventId: string, name: string, group?: string) {
  const [guest] = await saveGuests(eventId, [{ name, partySize: 1, group }]);
  const seat = (await listSeats(eventId)).find((s) => s.status === "FREE")!;
  await holdSeat(guest.id, seat.id);
  await confirmBooking(guest.id, "Meat", null);
  return { guest, seat };
}

describe("door mode §1 — field, default, payload", () => {
  it("an event created without a mode reads 'qr', and the public payload carries it", async () => {
    const event = await makeEvent(`Door Mode default ${Date.now()}-${Math.random()}`);
    expect(event.doorMode).toBe("qr");
    expect((await getEvent(event.id))?.doorMode).toBe("qr");
    expect(publicEvent(event).doorMode).toBe("qr");
  });

  it("create with 'name-list' persists, and the guest invite payload carries it", async () => {
    const { event } = await createEventWithHostSecret({
      name: `Door Mode namelist ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      doorMode: "name-list",
    });
    expect((await getEvent(event.id))?.doorMode).toBe("name-list");
    const [guest] = await saveGuests(event.id, [{ name: "Wedding Guest", partySize: 1 }]);
    const res = await inviteRoute(
      new NextRequest(`http://localhost/api/invite/${guest.token}`),
      { params: Promise.resolve({ token: guest.token! }) },
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.event.doorMode).toBe("name-list");
  });

  it("create with a bad mode is refused at the service, never stored", async () => {
    await expect(
      createEvent({
        name: `Door Mode bad ${Date.now()}`,
        date: "2027-03-12T19:00:00",
        venueId: "grand-hall",
        doorMode: "sms" as never,
      }),
    ).rejects.toThrow("doorMode must be qr or name-list.");
  });

  it("duplicate copies the mode — a setting, not a booking", async () => {
    const { event } = await createEventWithHostSecret({
      name: `Door Mode dup ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      doorMode: "name-list",
    });
    const { guest } = await confirmedGuest(event.id, "Dup Guest");
    const copy = await duplicateEvent(event.id, {
      name: `Door Mode dup copy ${Date.now()}`,
      date: "2027-06-12T19:00:00",
      withGuests: true,
    });
    expect(copy.event.doorMode).toBe("name-list");
    // The copy's guest is a fresh invite — never checked in.
    expect((await listGuests(copy.event.id)).some((g) => g.name === "Dup Guest")).toBe(true);
    expect((await listGuests(copy.event.id)).find((g) => g.name === "Dup Guest")?.status).not.toBe("ARRIVED");
    expect(await hasDoorCheckins(copy.event.id)).toBe(false);
    expect(guest.id).not.toBe((await listGuests(copy.event.id)).find((g) => g.name === "Dup Guest")?.id);
  });
});

describe("door mode §7 — change before, lock after", () => {
  it("flips both ways before the first check-in; codes unchanged; audit row written", async () => {
    const { event, hostSecret } = await createEventWithHostSecret({
      name: `Door Mode flip ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      doorMode: "name-list",
    });
    const [guest] = await saveGuests(event.id, [{ name: "Flip Guest", partySize: 1 }]);
    const codeBefore = guest.entryCode;

    const res = await patchJson(`http://localhost/api/events/${event.id}`, { doorMode: "qr" }, hostSecret);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.doorModeChanged).toEqual({ from: "name-list", to: "qr" });
    expect((await getEvent(event.id))?.doorMode).toBe("qr");
    expect((await listGuests(event.id)).find((g) => g.id === guest.id)?.entryCode).toBe(codeBefore);

    // Back again, same path — the flip is not one-way.
    await updateEventSettings(event.id, { doorMode: "name-list" });
    expect((await getEvent(event.id))?.doorMode).toBe("name-list");
    expect((await listGuests(event.id)).find((g) => g.id === guest.id)?.entryCode).toBe(codeBefore);

    const actions = (await listAudit(event.id)).map((e) => e.action);
    expect(actions).toContain("door_mode_changed");
  });

  it("a guest whose link is opened after the flip sees the new mode, same code", async () => {
    const { event } = await createEventWithHostSecret({
      name: `Door Mode flip link ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    const [guest] = await saveGuests(event.id, [{ name: "Late Link Guest", partySize: 1 }]);
    await updateEventSettings(event.id, { doorMode: "name-list" });
    const res = await inviteRoute(
      new NextRequest(`http://localhost/api/invite/${guest.token}`),
      { params: Promise.resolve({ token: guest.token! }) },
    );
    const data = await res.json();
    expect(data.event.doorMode).toBe("name-list");
    expect(data.guest.entryCode).toBe(guest.entryCode);
  });

  it("after the first check-in the mode is locked: service throws, PATCH is 409, nothing persists", async () => {
    const { event, hostSecret } = await createEventWithHostSecret({
      name: `Door Mode locked ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      doorMode: "name-list",
    });
    const { guest } = await confirmedGuest(event.id, "First In");
    const first = await checkIn({
      operationId: newOperationId(),
      guestId: guest.id,
      method: "manual-name",
      scannedAt: new Date().toISOString(),
      eventId: event.id,
    });
    expect(first.ok).toBe(true);
    expect(await hasDoorCheckins(event.id)).toBe(true);

    await expect(updateEventSettings(event.id, { doorMode: "qr" })).rejects.toThrow(
      DOOR_MODE_LOCKED_MESSAGE,
    );
    const res = await patchJson(`http://localhost/api/events/${event.id}`, { doorMode: "qr" }, hostSecret);
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("DOOR_MODE_LOCKED");
    expect((await getEvent(event.id))?.doorMode).toBe("name-list");

    // A no-op write (same mode again) is never locked — the host
    // saving Settings after the door opened must not fail.
    await updateEventSettings(event.id, { doorMode: "name-list" });
    expect((await getEvent(event.id))?.doorMode).toBe("name-list");
  });

  it("a bad mode through PATCH is a 400, never stored", async () => {
    const { event, hostSecret } = await createEventWithHostSecret({
      name: `Door Mode bad patch ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    const res = await patchJson(`http://localhost/api/events/${event.id}`, { doorMode: "sms" }, hostSecret);
    expect(res.status).toBe(400);
    expect((await getEvent(event.id))?.doorMode).toBe("qr");
  });
});

describe("door mode §5 — the method is recorded per path", () => {
  it("scan is 'qr', typed code is 'typed-code', manual is 'manual-name', host-confirmed is 'manual-host-confirmed'", async () => {
    const event = await makeEvent(`Door Mode methods ${Date.now()}-${Math.random()}`);
    const scanned = await confirmedGuest(event.id, "Scanned Sara");
    const typed = await confirmedGuest(event.id, "Typed Omar");
    const named = await confirmedGuest(event.id, "Named Laila");
    const hosted = await confirmedGuest(event.id, "Hosted Karim");

    // Scan path: the single-scan route, method 'qr'.
    const scanRes = await postJson(checkInRoute, "http://localhost/api/checkin", {
      operationId: newOperationId(),
      code: scanned.guest.entryCode,
      method: "qr",
      scannedAt: "2027-03-12T19:02:00.000Z",
      deviceLabel: "door",
      eventId: event.id,
    });
    expect(scanRes.status).toBe(200);

    // Typed path: same route, method 'typed-code'.
    const typedRes = await postJson(checkInRoute, "http://localhost/api/checkin", {
      operationId: newOperationId(),
      code: typed.guest.entryCode,
      method: "typed-code",
      scannedAt: "2027-03-12T19:03:00.000Z",
      deviceLabel: "door",
      eventId: event.id,
    });
    expect(typedRes.status).toBe(200);

    // Manual path: the manual route, plain and host-confirmed.
    const namedRes = await postJson(manualRoute, "http://localhost/api/checkin/manual", {
      operationId: newOperationId(),
      eventId: event.id,
      guestId: named.guest.id,
      scannedAt: "2027-03-12T19:04:00.000Z",
      deviceLabel: "door",
    });
    expect(namedRes.status).toBe(200);
    const hostedRes = await postJson(manualRoute, "http://localhost/api/checkin/manual", {
      operationId: newOperationId(),
      eventId: event.id,
      guestId: hosted.guest.id,
      hostConfirmed: true,
      scannedAt: "2027-03-12T19:05:00.000Z",
      deviceLabel: "door",
    });
    expect(hostedRes.status).toBe(200);

    const methods = await checkinMethodsForEvent(event.id);
    expect(methods.get(scanned.guest.id)).toBe("qr");
    expect(methods.get(typed.guest.id)).toBe("typed-code");
    expect(methods.get(named.guest.id)).toBe("manual-name");
    expect(methods.get(hosted.guest.id)).toBe("manual-host-confirmed");

    const views = await listGuests(event.id);
    const byId = new Map(views.map((g) => [g.id, g.checkinMethod]));
    expect(byId.get(scanned.guest.id)).toBe("qr");
    expect(byId.get(typed.guest.id)).toBe("typed-code");
    expect(byId.get(named.guest.id)).toBe("manual-name");
    expect(byId.get(hosted.guest.id)).toBe("manual-host-confirmed");

    expect(await checkinMethodBreakdown(event.id)).toEqual({
      qr: 1,
      typedCode: 1,
      manualName: 1,
      manualHostConfirmed: 1,
      walkIn: 0,
    });
  });

  it("a row written before the method column reads as unknown — never guessed", async () => {
    const event = await makeEvent(`Door Mode old row ${Date.now()}-${Math.random()}`);
    const { guest } = await confirmedGuest(event.id, "Old Row Guest");
    // A pre-column row: method NULL in the database.
    const db = await getDb();
    await db
      .prepare(
        `INSERT INTO checkin_events (id, guest_id, operation_id, scanned_at, received_at, device_label, method)
         VALUES (?, ?, ?, ?, ?, ?, NULL)`,
      )
      .run(
        `old-${Date.now()}`,
        guest.id,
        `old-op-${Date.now()}`,
        "2027-03-12T19:00:00.000Z",
        "2027-03-12T19:00:00.000Z",
        "door",
      );
    const views = await listGuests(event.id);
    expect(views.find((g) => g.id === guest.id)?.checkinMethod).toBeNull();
    expect(await checkinMethodBreakdown(event.id)).toEqual({
      qr: 0,
      typedCode: 0,
      manualName: 0,
      manualHostConfirmed: 0,
      walkIn: 0,
    });
  });
});

describe("door mode §4 — guest-id outbox entries", () => {
  it("an offline manual entry drains exactly once; a re-drain is alreadyEntered, one row", async () => {
    const event = await makeEvent(`Door Mode outbox ${Date.now()}-${Math.random()}`);
    const { guest } = await confirmedGuest(event.id, "Offline Omar");
    const opId = newOperationId();
    const entry = {
      operationId: opId,
      guestId: guest.id,
      method: "manual-name" as const,
      scannedAt: "2027-03-12T19:10:00.000Z",
      deviceLabel: "door",
      eventId: event.id,
    };
    const first = await syncCheckIns([entry]);
    expect(first.accepted).toHaveLength(1);
    expect(first.rejected).toHaveLength(0);
    const firstResult = first.accepted[0].result;
    expect(firstResult.ok).toBe(true);
    if (firstResult.ok) expect(firstResult.alreadyEntered).toBe(false);

    // The same operation id again — the outbox retried the drain.
    const again = await syncCheckIns([entry]);
    expect(again.accepted).toHaveLength(1);
    const againResult = again.accepted[0].result;
    expect(againResult.ok).toBe(true);
    if (againResult.ok) expect(againResult.alreadyEntered).toBe(true);

    const db = await getDb();
    const count = row<{ n: number }>(
      await db.prepare(`SELECT COUNT(*) AS n FROM checkin_events WHERE guest_id = ?`).get(guest.id),
    )?.n;
    expect(count).toBe(1);
    expect((await listGuests(event.id)).find((g) => g.id === guest.id)?.checkinMethod).toBe("manual-name");
  });

  it("a guest removed or declined before the sync is permanently rejected, never admitted", async () => {
    const event = await makeEvent(`Door Mode outbox reject ${Date.now()}-${Math.random()}`);
    const removed = await confirmedGuest(event.id, "Removed Rita");
    const declined = await confirmedGuest(event.id, "Declined Dina");
    await removeGuest(removed.guest.id);
    await declineInvitation(declined.guest.id);

    const result = await syncCheckIns([
      {
        operationId: newOperationId(),
        guestId: removed.guest.id,
        method: "manual-name" as const,
        scannedAt: "2027-03-12T19:11:00.000Z",
        deviceLabel: "door",
        eventId: event.id,
      },
      {
        operationId: newOperationId(),
        guestId: declined.guest.id,
        method: "manual-name" as const,
        scannedAt: "2027-03-12T19:12:00.000Z",
        deviceLabel: "door",
        eventId: event.id,
      },
    ]);
    expect(result.accepted).toHaveLength(0);
    expect(result.rejected).toHaveLength(2);
    expect(result.rejected.map((r) => r.permanent)).toEqual([true, true]);
    const db = await getDb();
    const count = row<{ n: number }>(
      await db
        .prepare(`SELECT COUNT(*) AS n FROM checkin_events WHERE guest_id IN (?, ?)`)
        .get(removed.guest.id, declined.guest.id),
    )?.n;
    expect(count).toBe(0);
  });

  it("the sync route refuses malformed manual entries: both code+guestId, or guestId without eventId", async () => {
    const event = await makeEvent(`Door Mode outbox bad ${Date.now()}-${Math.random()}`);
    const { guest } = await confirmedGuest(event.id, "Bad Entry Bilal");
    const both = await postJson(syncRoute, "http://localhost/api/checkin/sync", {
      events: [
        {
          operationId: newOperationId(),
          code: guest.entryCode,
          guestId: guest.id,
          scannedAt: "2027-03-12T19:13:00.000Z",
          eventId: event.id,
        },
      ],
    });
    expect(both.status).toBe(400);
    const noScope = await postJson(syncRoute, "http://localhost/api/checkin/sync", {
      events: [
        {
          operationId: newOperationId(),
          guestId: guest.id,
          scannedAt: "2027-03-12T19:13:00.000Z",
        },
      ],
    });
    expect(noScope.status).toBe(400);
  });

  it("a manual entry for a guest of ANOTHER event is rejected — same unknown answer, no leak", async () => {
    const eventA = await makeEvent(`Door Mode cross A ${Date.now()}-${Math.random()}`);
    const eventB = await makeEvent(`Door Mode cross B ${Date.now()}-${Math.random()}`);
    const { guest } = await confirmedGuest(eventA.id, "Cross-Event Carol");
    const res = await postJson(manualRoute, "http://localhost/api/checkin/manual", {
      operationId: newOperationId(),
      eventId: eventB.id,
      guestId: guest.id,
      scannedAt: "2027-03-12T19:14:00.000Z",
      deviceLabel: "door",
    });
    expect(res.status).toBe(404);
    const data = await res.json();
    expect(data.error).toBe("Unknown entry code");
    expect(await hasDoorCheckins(eventA.id)).toBe(false);
    expect(await hasDoorCheckins(eventB.id)).toBe(false);
  });
});

describe("door mode — edge cases (execution bar)", () => {
  it("same-name pair: search finds BOTH, with distinct table·seat and group; only the right one checks in", async () => {
    const event = await makeEvent(`Door Mode same name ${Date.now()}-${Math.random()}`);
    const first = await confirmedGuest(event.id, "Sara Ahmed", "Bride's family");
    const second = await confirmedGuest(event.id, "Sara Ahmed", "Groom's family");
    // Different SEATS (they may share a table — what must differ is
    // the table·seat a guest is read aloud at the door).
    expect(first.seat.id).not.toBe(second.seat.id);

    const res = await doorGuestsRoute(
      new NextRequest(
        `http://localhost/api/checkin/guests?event=${event.id}&q=${encodeURIComponent("Sara Ahmed")}`,
        { headers: doorCredHeaders(event.id) },
      ),
    );
    expect(res.status).toBe(200);
    const rows = (await res.json()).guests as {
      guestId: string;
      guestName: string;
      groupName: string | null;
      tableLabel: string | null;
      seatLabel: string | null;
    }[];
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((r) => r.groupName))).toEqual(new Set(["Bride's family", "Groom's family"]));
    expect(new Set(rows.map((r) => `${r.tableLabel} · ${r.seatLabel}`)).size).toBe(2);

    // Check in the SECOND Sara only.
    const manual = await postJson(manualRoute, "http://localhost/api/checkin/manual", {
      operationId: newOperationId(),
      eventId: event.id,
      guestId: second.guest.id,
      scannedAt: "2027-03-12T19:15:00.000Z",
      deviceLabel: "door",
    });
    expect(manual.status).toBe(200);
    const views = await listGuests(event.id);
    expect(views.find((g) => g.id === first.guest.id)?.status).not.toBe("ARRIVED");
    expect(views.find((g) => g.id === second.guest.id)?.status).toBe("ARRIVED");
  });

  it("a declined guest at the door is refused 409 NOT_CONFIRMED — no row, no admission", async () => {
    const event = await makeEvent(`Door Mode declined ${Date.now()}-${Math.random()}`);
    const { guest } = await confirmedGuest(event.id, "Declined Dalia");
    await declineInvitation(guest.id);
    const res = await postJson(manualRoute, "http://localhost/api/checkin/manual", {
      operationId: newOperationId(),
      eventId: event.id,
      guestId: guest.id,
      scannedAt: "2027-03-12T19:16:00.000Z",
      deviceLabel: "door",
    });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("NOT_CONFIRMED");
    const db = await getDb();
    const count = row<{ n: number }>(
      await db.prepare(`SELECT COUNT(*) AS n FROM checkin_events WHERE guest_id = ?`).get(guest.id),
    )?.n;
    expect(count).toBe(0);
    expect((await listGuests(event.id)).find((g) => g.id === guest.id)?.status).toBe("DECLINED");
  });

  it("a guest with no phone in QR mode still checks in by name — the manual path is the escape hatch", async () => {
    const event = await makeEvent(`Door Mode no phone ${Date.now()}-${Math.random()}`);
    const { guest } = await confirmedGuest(event.id, "No Phone Nabil");
    // QR mode (the default): no code is shown, so the door finds the
    // guest by name and checks them in manually.
    expect((await getEvent(event.id))?.doorMode).toBe("qr");
    const res = await postJson(manualRoute, "http://localhost/api/checkin/manual", {
      operationId: newOperationId(),
      eventId: event.id,
      guestId: guest.id,
      scannedAt: "2027-03-12T19:17:00.000Z",
      deviceLabel: "door",
    });
    expect(res.status).toBe(200);
    expect((await listGuests(event.id)).find((g) => g.id === guest.id)?.checkinMethod).toBe("manual-name");
  });

  it("deleting a scratch event removes its door rows too", async () => {
    const event = await makeEvent(`Door Mode cleanup ${Date.now()}-${Math.random()}`);
    const { guest } = await confirmedGuest(event.id, "Cleanup Guest");
    await checkIn({
      operationId: newOperationId(),
      guestId: guest.id,
      method: "manual-name",
      scannedAt: new Date().toISOString(),
      eventId: event.id,
    });
    await deleteEvent(event.id);
    const db = await getDb();
    const count = row<{ n: number }>(
      await db.prepare(`SELECT COUNT(*) AS n FROM checkin_events WHERE guest_id = ?`).get(guest.id),
    )?.n;
    expect(count).toBe(0);
  });
});
