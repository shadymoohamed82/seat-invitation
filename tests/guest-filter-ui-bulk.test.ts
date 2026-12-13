/**
 * Details Wave 2 slice 2 (Screen F): guest filter bar UI state +
 * bulk edit on the filtered+selected set only.
 *
 * Pins:
 * - Selection is a set of guest ids; bulk acts ONLY on
 *   selected ∩ currently-shown (filtered) ids — a guest selected
 *   under one filter and then filtered out is never bulk-edited.
 * - Server bulk (group/meal/remove) touches only the listed ids
 *   that belong to the event; ids from another event are ignored,
 *   never edited. Meal must be one of the event's options.
 * - The bulk route keeps the existing host authorization: no host
 *   secret, no action (403), exactly like the per-guest PATCH.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import {
  bulkSelectedIds,
  pruneSelection,
  selectShown,
  toggleSelected,
} from "@/lib/shared/guest-selection";
import { bulkUpdateGuests, getGuestById, saveGuests } from "@/features/guests";
import { POST as bulkRoute } from "@/app/api/events/[id]/guests/bulk/route";
import { createEventWithHostSecret } from "@/features/events";
import { ensureVenues } from "@/features/seating";

await useTempDb();

describe("selection leaf — bulk acts only on filtered+selected", () => {
  it("toggles one guest without touching the rest", () => {
    const start = new Set(["a", "b"]);
    expect([...toggleSelected(start, "a")]).toEqual(["b"]);
    expect([...toggleSelected(start, "c")].sort()).toEqual(["a", "b", "c"]);
    // Input set is never mutated (React state safety).
    expect([...start]).toEqual(["a", "b"]);
  });

  it("select-shown adds exactly the shown ids, keeping earlier picks", () => {
    const next = selectShown(new Set(["x"]), ["a", "b"]);
    expect([...next].sort()).toEqual(["a", "b", "x"]);
  });

  it("bulk ids are selected ∩ shown — filtered-out picks are excluded", () => {
    const selected = new Set(["a", "b", "c"]);
    // Filter now shows only b and d: bulk must act on b alone.
    expect(bulkSelectedIds(selected, ["b", "d"])).toEqual(["b"]);
    expect(bulkSelectedIds(selected, [])).toEqual([]);
    expect(bulkSelectedIds(new Set(), ["a"])).toEqual([]);
  });

  it("prune drops ids that no longer exist after a reload", () => {
    expect([...pruneSelection(new Set(["a", "gone"]), ["a", "b"])]).toEqual(["a"]);
  });
});

describe("server bulk update — only listed ids of this event", () => {
  it("set-group touches only the listed guests", async () => {
    const event = await makeEvent(`Bulk group ${Date.now()}`);
    const guests = await saveGuests(event.id, [
      { name: "Bulk One", partySize: 1 },
      { name: "Bulk Two", partySize: 1 },
      { name: "Bulk Three", partySize: 1, group: "Family" },
    ]);
    const result = await bulkUpdateGuests(event.id, [guests[0].id, guests[1].id], {
      action: "set-group",
      group: "Work",
    });
    expect(result.updated).toBe(2);
    expect((await getGuestById(guests[0].id))?.group).toBe("Work");
    expect((await getGuestById(guests[1].id))?.group).toBe("Work");
    // The unlisted guest is untouched.
    expect((await getGuestById(guests[2].id))?.group).toBe("Family");
  });

  it("ignores ids from another event (no cross-event edit)", async () => {
    const eventA = await makeEvent(`Bulk A ${Date.now()}`);
    const eventB = await makeEvent(`Bulk B ${Date.now()}`);
    const [guestA] = await saveGuests(eventA.id, [{ name: "A Guest", partySize: 1 }]);
    const [guestB] = await saveGuests(eventB.id, [
      { name: "B Guest", partySize: 1, group: "Family" },
    ]);
    const result = await bulkUpdateGuests(eventA.id, [guestA.id, guestB.id, "no-such-id"], {
      action: "set-group",
      group: "Work",
    });
    expect(result.updated).toBe(1);
    expect((await getGuestById(guestB.id))?.group).toBe("Family");
  });

  it("set-meal and remove act only on listed ids; remove writes tombstones", async () => {
    const event = await makeEvent(`Bulk meal ${Date.now()}`);
    const guests = await saveGuests(event.id, [
      { name: "Meal One", partySize: 1 },
      { name: "Meal Two", partySize: 1 },
      { name: "Meal Three", partySize: 1 },
    ]);
    const meal = await bulkUpdateGuests(event.id, [guests[0].id], {
      action: "set-meal",
      meal: event.mealOptions[0],
    });
    expect(meal.updated).toBe(1);
    expect((await getGuestById(guests[0].id))?.meal).toBe(event.mealOptions[0]);
    expect((await getGuestById(guests[1].id))?.meal ?? null).toBeNull();

    const removed = await bulkUpdateGuests(event.id, [guests[1].id], { action: "remove" });
    expect(removed.updated).toBe(1);
    expect(await getGuestById(guests[1].id)).toBeUndefined();
    expect(await getGuestById(guests[2].id)).toBeDefined();
  });

  it("duplicate ids are applied once", async () => {
    const event = await makeEvent(`Bulk dup ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Dup Guest", partySize: 1 }]);
    const result = await bulkUpdateGuests(event.id, [guest.id, guest.id], {
      action: "set-group",
      group: "Work",
    });
    expect(result.updated).toBe(1);
  });
});

describe("bulk route — host authorization unchanged", () => {
  it("refuses without the host secret and changes nothing", async () => {
    const event = await makeEvent(`Bulk auth ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [
      { name: "Auth Guest", partySize: 1, group: "Family" },
    ]);
    const res = await bulkRoute(
      new NextRequest(`http://localhost/api/events/${event.id}/guests/bulk`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guestIds: [guest.id],
          action: "set-group",
          group: "Work",
        }),
      }),
      { params: Promise.resolve({ id: event.id }) },
    );
    expect(res.status).toBe(403);
    expect((await getGuestById(guest.id))?.group).toBe("Family");
  });

  it("rejects a meal that is not one of the event's options", async () => {
    await ensureVenues();
    const { event, hostSecret } = await createEventWithHostSecret({
      name: `Bulk meal guard ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    const [guest] = await saveGuests(event.id, [{ name: "Guard Guest", partySize: 1 }]);
    const res = await bulkRoute(
      new NextRequest(`http://localhost/api/events/${event.id}/guests/bulk?host=${hostSecret}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guestIds: [guest.id],
          action: "set-meal",
          meal: "Not A Real Meal",
        }),
      }),
      { params: Promise.resolve({ id: event.id }) },
    );
    expect(res.status).toBe(400);
    expect((await getGuestById(guest.id))?.meal ?? null).toBeNull();
  });
});
