/**
 * Phase 3, M5 — Settings, seatless rules (API level + structural pin).
 *
 * - PATCH mealOptions [] stores [] (the min(1) rule is gone — the
 *   server accepted [] in M2; this pins it at the Settings route).
 * - Removing a meal guests chose on a SEATLESS event still refuses
 *   with 409 — and the count is GUESTS (3 people), not seats
 *   (mealBookingCounts counts by status without seats). With the
 *   host's explicit confirmation the same PATCH succeeds.
 * - Attaching a hall to a no-hall event works through
 *   changeEventVenue (the Settings "Add a hall" action): the venue
 *   lands, tables rebuild, seating is back on.
 * - The SettingsForm render rules are pinned structurally (the form
 *   fetches on mount, so — like the Dashboard composer in
 *   tests/dashboard-split.test.ts — its gates are pinned by shape;
 *   the rendered result is pinned by verify:screens in M7).
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import {
  createEvent,
  createEventWithHostSecret,
  getEvent,
} from "@/features/events";
import {
  changeEventVenue,
  listTables,
} from "@/features/seating";
import { hasSeating } from "@/lib/types";
import { saveGuests } from "@/features/guests";
import { confirmBooking } from "@/features/seating";
import { PATCH as patchEvent } from "@/app/api/events/[id]/route";

await useTempDb();

function patchJson(url: string, body: Record<string, unknown>, hostSecret: string) {
  return patchEvent(
    new NextRequest(`${url}?host=${encodeURIComponent(hostSecret)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: url.split("/").pop()! }) },
  );
}

async function makeSeatlessEvent(name: string, mealOptions?: string[]) {
  return createEvent({
    name,
    date: "2027-03-12T19:00:00",
    venueId: null,
    ...(mealOptions !== undefined ? { mealOptions } : {}),
  });
}

describe("Settings PATCH — meals may be [] (M5)", () => {
  it("PATCH mealOptions [] stores [] on a seated event", async () => {
    const { event, hostSecret } = await createEventWithHostSecret({
      name: `No Meals ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    const res = await patchJson(
      `http://localhost/api/events/${event.id}`,
      { mealOptions: [], mealOptionsAr: [] },
      hostSecret,
    );
    expect(res.status).toBe(200);
    expect((await getEvent(event.id))?.mealOptions).toEqual([]);
  });

  it("removing a chosen meal on a seatless event → 409 naming GUESTS; confirmed → 200", async () => {
    // Through the host-secret path so PATCH has a credential.
    const hosted = await createEventWithHostSecret({
      name: `Meal Guard 2 ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: null,
      mealOptions: ["Meat", "Vegetarian"],
    });
    const [a, b] = await saveGuests(hosted.event.id, [
      { name: "A", partySize: 2 },
      { name: "B", partySize: 1 },
    ]);
    await confirmBooking(a.id, "Meat", null);
    await confirmBooking(b.id, "Meat", null);
    const refused = await patchJson(
      `http://localhost/api/events/${hosted.event.id}`,
      { mealOptions: ["Vegetarian"], mealOptionsAr: [""] },
      hosted.hostSecret,
    );
    expect(refused.status).toBe(409);
    const body = await refused.json();
    // 3 guests chose Meat (party 2 + party 1) — the count is people,
    // and the noun says guests, never seats.
    expect(body.error).toContain("Meat: 3 guests");
    expect((await getEvent(hosted.event.id))?.mealOptions).toEqual(["Meat", "Vegetarian"]);
    const confirmed = await patchJson(
      `http://localhost/api/events/${hosted.event.id}`,
      { mealOptions: ["Vegetarian"], mealOptionsAr: [""], confirmMealRemoval: true },
      hosted.hostSecret,
    );
    expect(confirmed.status).toBe(200);
    expect((await getEvent(hosted.event.id))?.mealOptions).toEqual(["Vegetarian"]);
  });
});

describe("Settings — attaching a hall to a no-hall event", () => {
  it("changeEventVenue from null builds tables and turns seating on", async () => {
    const event = await makeSeatlessEvent(`Attach ${Date.now()}`, ["Meat dish"]);
    expect(hasSeating(event, await listTables(event.id))).toBe(false);
    const [guest] = await saveGuests(event.id, [{ name: "Early Guest", partySize: 1 }]);
    await confirmBooking(guest.id, "Meat dish", null);
    const { event: updated } = await changeEventVenue(event.id, "grand-hall");
    expect(updated.venueId).toBe("grand-hall");
    const tables = await listTables(event.id);
    expect(tables.length).toBeGreaterThan(0);
    expect(hasSeating(updated, tables)).toBe(true);
    // The already-confirmed guest keeps their confirmation (they
    // pick a seat from their link — the entry card offers the change).
    const { getGuestById } = await import("@/features/guests");
    expect((await getGuestById(guest.id))?.status).toBe("CONFIRMED");
  });
});

describe("SettingsForm — seatless render rules (structural pin)", () => {
  it("no min(1) meal refusal; deadline/dial/photo gated; toggle + add-hall present", () => {
    // Row 5 slice 5G: SettingsForm split by section + actions —
    // the pin reads the form and its extracted pieces together,
    // assertions unchanged.
    const src = [
      "src/components/SettingsForm.tsx",
      "src/components/settings/SettingsDetailsSection.tsx",
      "src/components/settings/SettingsHallSection.tsx",
      "src/components/settings/SettingsDoorSection.tsx",
      // Details Wave 2 slice 6: the pick-mode dial moved to the
      // Guests section — the pin reads it there.
      "src/components/settings/SettingsGuestsSection.tsx",
      "src/components/settings/settings-actions.ts",
    ]
      .map((f) => fs.readFileSync(path.join(process.cwd(), f), "utf8"))
      .join("\n");
    // The min(1) refusal is gone: no mealRequired refusal in save(),
    // no disabled remove button holding the last meal.
    expect(src).not.toContain("mealOptions.length < 1");
    expect(src).not.toContain("disabled={meals.length <= 1}");
    expect(src).toContain("mealNoneHint");
    // The numbers deadline hides when neither meals nor seating exist.
    expect(src).toContain("(event.mealOptions.length > 0 || seatingNow) && (");
    // The pick-mode dial governs shared-link replies too: it shows
    // with seating OR a general link, hides only with neither.
    expect(src).toContain("{(seatingNow || generalLink) && (");
    expect(src).toContain("if (!seatingNow && !generalLink) return null");
    // The venue photo hides without a venue.
    expect(src).toContain("{venue && (");
    // The seating toggle calls its route and names both directions.
    expect(src).toContain("/seating-toggle");
    expect(src).toContain("seatingTurnOff");
    expect(src).toContain("seatingTurnOn");
    expect(src).toContain("seatingOffRefused");
    // The venue-change section becomes "Add a hall" with no venue.
    expect(src).toContain("addHallTitle");
    expect(src).toContain("addHallConfirm");
    expect(src).toContain("addHallWhat");
  });
});
