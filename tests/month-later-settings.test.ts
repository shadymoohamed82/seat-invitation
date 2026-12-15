/**
 * Month-later lifecycle: a finished night stays tendable.
 * Before: any Settings save after the event date died on the
 * unmoved past date (client guard + future-date schema).
 * Now: unmoved past date saves, moved-to-past refused, future
 * reschedule still works. Temp DB only, no live data.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb } from "./setup";
import { createEventWithHostSecret, getEvent } from "@/features/events";
import { PATCH as patchEventRoute } from "@/app/api/events/[id]/route";
import {
  isSameEventInstant,
  settingsDateMovedToPast,
} from "@/lib/shared/settings-date";

await useTempDb();

const PAST = "2026-11-15T19:00:00.000Z";

async function pastEvent() {
  const { event, hostSecret } = await createEventWithHostSecret({
    name: "Finished Night",
    date: PAST,
    venueId: null,
  } as never);
  return { event, hostSecret: hostSecret! };
}

function patch(id: string, secret: string, body: Record<string, unknown>) {
  return patchEventRoute(
    new NextRequest(
      `http://localhost/api/events/${id}?host=${encodeURIComponent(secret)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    ),
    { params: Promise.resolve({ id }) },
  );
}

describe("settings-date leaf", () => {
  it("form truncation is not a move; a different past day is", () => {
    expect(isSameEventInstant("2026-11-15T19:00:00.000Z", "2026-11-15T19:00:30.000Z")).toBe(true);
    expect(isSameEventInstant(PAST, PAST)).toBe(true);
    const now = new Date("2026-12-15T12:00:00Z");
    expect(settingsDateMovedToPast({ next: PAST, current: PAST, now })).toBe(false);
    expect(
      settingsDateMovedToPast({ next: "2026-11-20T19:00:00Z", current: PAST, now }),
    ).toBe(true);
    expect(
      settingsDateMovedToPast({ next: "2027-11-20T19:00:00Z", current: PAST, now }),
    ).toBe(false);
  });
});

describe("PATCH settings a month later", () => {
  it("saves a name fix with the unmoved past date resent", async () => {
    const { event, hostSecret } = await pastEvent();
    const res = await patch(event.id, hostSecret, {
      name: "Finished Night, corrected",
      date: PAST,
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.dateChanged).toBe(false);
    expect((await getEvent(event.id))?.name).toBe("Finished Night, corrected");
  });

  it("saves with no date field at all", async () => {
    const { event, hostSecret } = await pastEvent();
    const res = await patch(event.id, hostSecret, { name: "Still mine" });
    expect(res.status).toBe(200);
  });

  it("refuses moving the date to another past day, nothing persists", async () => {
    const { event, hostSecret } = await pastEvent();
    const res = await patch(event.id, hostSecret, {
      name: "Should not save",
      date: "2026-11-20T19:00:00.000Z",
    });
    expect(res.status).toBe(400);
    expect((await getEvent(event.id))?.name).toBe("Finished Night");
  });

  it("still allows rescheduling into the future", async () => {
    const { event, hostSecret } = await pastEvent();
    const res = await patch(event.id, hostSecret, {
      date: "2027-11-15T19:00:00.000Z",
    });
    expect(res.status).toBe(200);
    expect((await res.json()).dateChanged).toBe(true);
  });
});
