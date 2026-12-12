/**
 * Deleted-event tombstones (v2.4, item 5 — Shady: guest links after
 * deletion said "An error occurred").
 *
 * deleteEvent writes one tombstone row per event and one per
 * invitation token, in the same transaction as the delete. Every
 * surface that knew the event then answers 410 "Event was deleted
 * by the host" with the event name — the invite link, the .ics, the
 * general link (by event id), the public event info, and the host
 * dashboard — instead of a generic 404. Unknown tokens/events are
 * still plain 404s: a tombstone exists only for something that was
 * really deleted.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import { getDb, row } from "@/lib/db";
import {
  deleteEvent,
  getDeletedEvent,
  getDeletedEventByToken,
} from "@/features/events";
import { saveGuests } from "@/features/guests";
import { GET as inviteGET } from "@/app/api/invite/[token]/route";
import { GET as icsGET } from "@/app/api/invite/[token]/ics/route";
import { POST as generalPOST } from "@/app/api/invite/general/[eventId]/route";
import { GET as publicGET } from "@/app/api/events/[id]/public/route";
import {
  DELETE as eventDELETE,
  GET as eventGET,
} from "@/app/api/events/[id]/route";

await useTempDb();

async function makeDeletedEvent() {
  const event = await makeEvent(`Deleted ${Date.now()}-${Math.random()}`);
  const [guest] = await saveGuests(event.id, [{ name: "Doomed Guest", partySize: 1 }]);
  const token = guest.token!;
  expect(await deleteEvent(event.id)).toBe(true);
  return { event, token };
}

describe("deleteEvent tombstones (library)", () => {
  it("writes the event and per-token tombstones in the delete", async () => {
    const { event, token } = await makeDeletedEvent();
    const tomb = await getDeletedEvent(event.id);
    expect(tomb?.eventName).toBe(event.name);
    expect(tomb?.deletedAt).toBeTruthy();
    expect((await getDeletedEventByToken(token))?.eventId).toBe(event.id);
    expect((await getDeletedEventByToken(token))?.eventName).toBe(event.name);
  });

  it("returns false and keeps the tombstone on a second delete", async () => {
    const { event, token } = await makeDeletedEvent();
    expect(await deleteEvent(event.id)).toBe(false);
    expect((await getDeletedEvent(event.id))?.eventName).toBe(event.name);
    expect((await getDeletedEventByToken(token))?.eventId).toBe(event.id);
  });

  it("an event with no guests still gets an event tombstone", async () => {
    const event = await makeEvent(`Empty deleted ${Date.now()}-${Math.random()}`);
    expect(await deleteEvent(event.id)).toBe(true);
    expect((await getDeletedEvent(event.id))?.eventName).toBe(event.name);
    expect(await getDeletedEvent("no-such-event")).toBeUndefined();
    expect(await getDeletedEventByToken("no-such-token")).toBeUndefined();
  });

  it("the tombstone rows survive in the database (not cleaned up)", async () => {
    const { event } = await makeDeletedEvent();
    const n = row<{ n: number }>(
      await (await getDb()).prepare(`SELECT COUNT(*) AS n FROM deleted_events WHERE event_id = ?`)
        .get(event.id),
    )?.n;
    expect(n).toBe(1);
  });
});

describe("deleted-event surfaces answer 410", () => {
  const inviteParams = (token: string) => ({
    params: Promise.resolve({ token }),
  });
  const eventParams = (id: string) => ({ params: Promise.resolve({ id }) });
  // The general-link route's folder is [eventId], not [id] — the
  // param key must match, or eventId arrives undefined.
  const generalParams = (eventId: string) => ({
    params: Promise.resolve({ eventId }),
  });

  it("invite GET: 410 with the event name; unknown token stays 404", async () => {
    const { token, event } = await makeDeletedEvent();
    const res = await inviteGET(
      new NextRequest(new URL(`http://localhost/api/invite/${token}`)),
      inviteParams(token),
    );
    expect(res.status).toBe(410);
    const body = await res.json();
    expect(body.code).toBe("EVENT_DELETED");
    expect(body.deleted).toBe(true);
    expect(body.eventName).toBe(event.name);

    const unknown = await inviteGET(
      new NextRequest(new URL("http://localhost/api/invite/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")),
      inviteParams("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"),
    );
    expect(unknown.status).toBe(404);
  });

  it(".ics GET: 410 for a deleted guest", async () => {
    const { token, event } = await makeDeletedEvent();
    const res = await icsGET(
      new NextRequest(new URL(`http://localhost/api/invite/${token}/ics`)),
      inviteParams(token),
    );
    expect(res.status).toBe(410);
    expect((await res.json()).eventName).toBe(event.name);
  });

  it("general-link register POST: 410 by event id; unknown event stays 404", async () => {
    const { event } = await makeDeletedEvent();
    const deleted = await generalPOST(
      new NextRequest(new URL(`http://localhost/api/invite/general/${event.id}`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Late Guest" }),
      }),
      generalParams(event.id),
    );
    expect(deleted.status).toBe(410);
    expect((await deleted.json()).code).toBe("EVENT_DELETED");

    const unknown = await generalPOST(
      new NextRequest(new URL("http://localhost/api/invite/general/no-such-event"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Late Guest" }),
      }),
      generalParams("no-such-event"),
    );
    expect(unknown.status).toBe(404);
  });

  it("public event info GET: 410 for a deleted event", async () => {
    const { event } = await makeDeletedEvent();
    const res = await publicGET(
      new NextRequest(new URL(`http://localhost/api/events/${event.id}/public`)),
      eventParams(event.id),
    );
    expect(res.status).toBe(410);
    expect((await res.json()).eventName).toBe(event.name);
  });

  it("host dashboard GET and DELETE: 410 for a deleted event", async () => {
    const { event } = await makeDeletedEvent();
    const get = await eventGET(
      new NextRequest(new URL(`http://localhost/api/events/${event.id}`)),
      eventParams(event.id),
    );
    expect(get.status).toBe(410);
    expect((await get.json()).eventName).toBe(event.name);

    const del = await eventDELETE(
      new NextRequest(new URL(`http://localhost/api/events/${event.id}`), {
        method: "DELETE",
      }),
      eventParams(event.id),
    );
    expect(del.status).toBe(410);
  });
});
