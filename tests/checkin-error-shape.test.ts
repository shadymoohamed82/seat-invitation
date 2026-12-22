/**
 * Wave 4 D1 — check-in routes return the unified error shape
 * { error, code } (v2.7 contract), not the legacy
 * { ok: false, error: "<CODE>", message: "..." } shape.
 *
 * Covers: wrong PIN on the scan route, unconfirmed-guest scan,
 * unknown code, the door guest-lookup route without a PIN, and the
 * remaining three check-in routes (manual, sync, still-outside —
 * unified in the Wave 4 follow-up, incl. the EVENT_FINISHED
 * registry code and the DoorView read moving to `data.code`).
 * The UI readers stay safe: CheckInPage reads data.code first
 * (falling back to data.error), DoorView switches on status and
 * reads EVENT_FINISHED from `data.code`, and the outbox drain
 * keys on res.ok only.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent, doorCredHeaders, doorCredentials } from "./setup";
import { rotateDoorCredential } from "@/lib/door-credential";
import { saveGuests } from "@/features/guests";
import { confirmBooking, holdSeat } from "@/features/seating";
import {
  createEvent,
  updateEventSettings,
} from "@/features/events";
import { listSeats } from "@/features/seating";
import { newId, newOperationId } from "@/lib/tokens";
import { noticeForCode } from "@/lib/error-ui";
import { dicts } from "@/lib/i18n";
import { POST as checkInRoute } from "@/app/api/checkin/route";
import { GET as doorGuestsRoute } from "@/app/api/checkin/guests/route";
import { POST as manualRoute } from "@/app/api/checkin/manual/route";
import { POST as syncRoute } from "@/app/api/checkin/sync/route";
import { GET as stillOutsideRoute } from "@/app/api/checkin/still-outside/route";

await useTempDb();

const PIN = "1357";

async function postCheckIn(body: Record<string, unknown>) {
  const req = new NextRequest("http://localhost/api/checkin", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return checkInRoute(req);
}

describe("check-in unified error shape (Wave 4 D1)", () => {
  it("wrong PIN is 403 { error, code: WRONG_PIN } — no legacy ok/error-code shape", async () => {
    const event = await makeEvent(`D1 wrong PIN ${Date.now()}-${Math.random()}`);
    await updateEventSettings(event.id, { doorPin: PIN });
    const [guest] = await saveGuests(event.id, [{ name: "Guest", partySize: 1 }]);
    const res = await postCheckIn({
      operationId: newOperationId(),
      code: guest.entryCode!,
      scannedAt: new Date().toISOString(),
      eventId: event.id,
      pin: "9999",
    });
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.code).toBe("WRONG_PIN");
    expect(typeof data.error).toBe("string");
    expect(data.error).not.toBe("WRONG_PIN");
    expect(data).not.toHaveProperty("ok");
  });

  it("unconfirmed guest is 409 { error, code: NOT_CONFIRMED }", async () => {
    const event = await makeEvent(`D1 unconfirmed ${Date.now()}-${Math.random()}`);
    await updateEventSettings(event.id, { doorPin: PIN });
    const [guest] = await saveGuests(event.id, [{ name: "Not Yet", partySize: 1 }]);
    const res = await postCheckIn({
      operationId: newOperationId(),
      code: guest.entryCode!,
      scannedAt: new Date().toISOString(),
      eventId: event.id,
      pin: PIN,
    });
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.code).toBe("NOT_CONFIRMED");
    expect(data.error).toMatch(/no confirmed booking/);
    expect(data).not.toHaveProperty("ok");
  });

  it("unknown code is 404 { error, code: NOT_FOUND }", async () => {
    const event = await makeEvent(`D1 unknown ${Date.now()}-${Math.random()}`);
    await updateEventSettings(event.id, { doorPin: PIN });
    const res = await postCheckIn({
      operationId: newOperationId(),
      code: "ML-XXXX-XX",
      scannedAt: new Date().toISOString(),
      eventId: event.id,
      pin: PIN,
    });
    expect(res.status).toBe(404);
    const data = await res.json();
    expect(data.code).toBe("NOT_FOUND");
    expect(data).not.toHaveProperty("ok");
  });

  it("door guest lookup without a PIN is 403 { error, code: WRONG_PIN }", async () => {
    const event = await makeEvent(`D1 guests ${Date.now()}-${Math.random()}`);
    await updateEventSettings(event.id, { doorPin: PIN });
    const [guest] = await saveGuests(event.id, [{ name: "Guest", partySize: 1 }]);
    const seat = (await listSeats(event.id)).find((s) => s.status === "FREE")!;
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat", null);

    const denied = await doorGuestsRoute(
      new NextRequest(`http://localhost/api/checkin/guests?event=${event.id}`, {
        headers: doorCredHeaders(event.id),
      }),
    );
    expect(denied.status).toBe(403);
    const deniedData = await denied.json();
    expect(deniedData.code).toBe("WRONG_PIN");
    expect(deniedData.error).not.toBe("WRONG_PIN");
    expect(deniedData).not.toHaveProperty("ok");

    const allowed = await doorGuestsRoute(
      new NextRequest(`http://localhost/api/checkin/guests?event=${event.id}`, {
        headers: { ...doorCredHeaders(event.id), "x-door-pin": PIN },
      }),
    );
    expect(allowed.status).toBe(200);
  });
});

describe("check-in unified error shape — manual / sync / still-outside (Wave 4 D1 follow-up)", () => {
  async function postManual(body: Record<string, unknown>) {
    return manualRoute(
      new NextRequest("http://localhost/api/checkin/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...doorCredHeaders(body.eventId as string) },
        body: JSON.stringify(body),
      }),
    );
  }

  function manualBody(eventId: string, guestId: string, pin: string) {
    return {
      operationId: newOperationId(),
      eventId,
      guestId,
      scannedAt: new Date().toISOString(),
      pin,
    };
  }

  it("manual wrong PIN is 403 { error, code: WRONG_PIN }", async () => {
    const event = await makeEvent(`D1 manual PIN ${Date.now()}-${Math.random()}`);
    await updateEventSettings(event.id, { doorPin: PIN });
    const [guest] = await saveGuests(event.id, [{ name: "Guest", partySize: 1 }]);
    const res = await postManual(manualBody(event.id, guest.id, "9999"));
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.code).toBe("WRONG_PIN");
    expect(data.error).not.toBe("WRONG_PIN");
    expect(data).not.toHaveProperty("ok");
  });

  it("manual on a finished event is 409 { error, code: EVENT_FINISHED }", async () => {
    const event = await createEvent({
      name: `D1 finished ${Date.now()}-${Math.random()}`,
      date: "2020-06-15T19:00:00",
      venueId: "grand-hall",
    });
    await updateEventSettings(event.id, { doorPin: PIN });
    doorCredentials.set(event.id, (await rotateDoorCredential(event.id))!);
    const [guest] = await saveGuests(event.id, [{ name: "Guest", partySize: 1 }]);
    const res = await postManual(manualBody(event.id, guest.id, PIN));
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.code).toBe("EVENT_FINISHED");
    expect(data.error).toMatch(/finished/i);
    expect(data).not.toHaveProperty("ok");
  });

  it("manual unknown guest is 404 { error, code: NOT_FOUND }", async () => {
    const event = await makeEvent(`D1 manual unknown ${Date.now()}-${Math.random()}`);
    await updateEventSettings(event.id, { doorPin: PIN });
    const res = await postManual(manualBody(event.id, newId(), PIN));
    expect(res.status).toBe(404);
    const data = await res.json();
    expect(data.code).toBe("NOT_FOUND");
    expect(data).not.toHaveProperty("ok");
  });

  it("manual unconfirmed guest is 409 { error, code: NOT_CONFIRMED }", async () => {
    const event = await makeEvent(`D1 manual unconfirmed ${Date.now()}-${Math.random()}`);
    await updateEventSettings(event.id, { doorPin: PIN });
    const [guest] = await saveGuests(event.id, [{ name: "Not Yet", partySize: 1 }]);
    const res = await postManual(manualBody(event.id, guest.id, PIN));
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.code).toBe("NOT_CONFIRMED");
    expect(data).not.toHaveProperty("ok");
  });

  it("manual check-in succeeds end to end (200, no regression)", async () => {
    const event = await makeEvent(`D1 manual ok ${Date.now()}-${Math.random()}`);
    await updateEventSettings(event.id, { doorPin: PIN });
    const [guest] = await saveGuests(event.id, [{ name: "Guest", partySize: 1 }]);
    const seat = (await listSeats(event.id)).find((s) => s.status === "FREE")!;
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat", null);
    const res = await postManual(manualBody(event.id, guest.id, PIN));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.guestName).toBe("Guest");
    expect(data.alreadyEntered).toBe(false);
  });

  it("sync wrong PIN is 403 { error, code: WRONG_PIN }", async () => {
    const event = await makeEvent(`D1 sync PIN ${Date.now()}-${Math.random()}`);
    await updateEventSettings(event.id, { doorPin: PIN });
    const [guest] = await saveGuests(event.id, [{ name: "Guest", partySize: 1 }]);
    const res = await syncRoute(
      new NextRequest("http://localhost/api/checkin/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...doorCredHeaders(event.id) },
        body: JSON.stringify({
          events: [
            {
              operationId: newOperationId(),
              code: guest.entryCode!,
              scannedAt: new Date().toISOString(),
              eventId: event.id,
              pin: "9999",
            },
          ],
        }),
      }),
    );
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.code).toBe("WRONG_PIN");
    expect(data).not.toHaveProperty("ok");
  });

  it("still-outside wrong PIN is 403 { error, code: WRONG_PIN }", async () => {
    const event = await makeEvent(`D1 outside PIN ${Date.now()}-${Math.random()}`);
    await updateEventSettings(event.id, { doorPin: PIN });
    const res = await stillOutsideRoute(
      new NextRequest(
        `http://localhost/api/checkin/still-outside?event=${event.id}&pin=9999`,
        { headers: doorCredHeaders(event.id) },
      ),
    );
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.code).toBe("WRONG_PIN");
    expect(data).not.toHaveProperty("ok");
  });

  it("EVENT_FINISHED maps to the door-finished copy, EN + AR", async () => {
    const en = noticeForCode(dicts.en, "EVENT_FINISHED", 409);
    expect(en.title).toBe("This event is finished");
    expect(en.action).toBeTruthy();
    const ar = noticeForCode(dicts.ar, "EVENT_FINISHED", 409);
    expect(ar.title).toBe("الفعالية دي خلصت");
    expect(ar.action).toBeTruthy();
  });
});
