/**
 * Wave 4 Slice 1 — hall-twin fidelity.
 * A1: 2D and 3D resolve the SAME feature truth (no invented dance
 * floor / screen / stage). Door + seat camera poses are pure math.
 * Locked-edit consequences are planned before anything is applied.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { resolveTwinFeatures } from "@/lib/shared/twin-features";
import { planLayoutConsequences } from "@/lib/shared/layout-consequences";
import {
  doorViewPose, seatViewPose, wholeHallPose,
} from "@/components/hall3d/geometry";
import type { HallFeature, TableSpec, TableWithSeats } from "@/lib/types";

const tbl = (label: string, x: number, y: number, seats = 8): TableWithSeats => ({
  id: label, eventId: "e", label, kind: "long", x, y, vip: false,
  seats: Array.from({ length: seats }, (_, i) => ({
    id: `${label}-${i + 1}`, tableId: label, eventId: "e",
    label: String(i + 1), status: "FREE", heldByGuestId: null,
    holdExpiresAt: null, bookedByGuestId: null, tableLabel: label,
    tableKind: "long", tableVip: false, tableX: x, tableY: y,
  })) as TableWithSeats["seats"],
});
// Photo hall: 8 long tables, centre aisle clear, NO dance floor.
const photoHall = [20, 80].flatMap((x) => [25, 45, 65, 85].map((y, i) => tbl(`T-${x}-${i}`, x, y)));
const stage: HallFeature = { label: "STAGE", x0: 15, x1: 85, y0: 2, y1: 9 };
const entrance: HallFeature = { label: "ENTRANCE", x0: 37, x1: 63, y0: 94.5, y1: 98.5 };

describe("A1 twin feature truth (2D = 3D)", () => {
  it("no dance floor invented when the venue lists none, centre clear", () => {
    const r = resolveTwinFeatures(photoHall, [stage, entrance]);
    expect(r.danceFloor).toBeNull();
    expect(r.stage).toEqual(stage);
    expect(r.entrance).toEqual(entrance);
    expect(r.extras).toEqual([]);
  });
  it("dance floor + screen drawn only when listed, at listed geometry", () => {
    const dance: HallFeature = { label: "DANCE FLOOR", x0: 40, x1: 60, y0: 40, y1: 60 };
    const screen: HallFeature = { label: "SCREEN", x0: 35, x1: 65, y0: 2, y1: 5 };
    const r = resolveTwinFeatures(photoHall, [stage, entrance, dance, screen]);
    expect(r.danceFloor).toEqual(dance);
    expect(r.extras).toEqual([screen]);
  });
  it("legacy hall without features keeps the old centre-clear rule", () => {
    expect(resolveTwinFeatures(photoHall, null).danceFloor).not.toBeNull();
    const covered = [...photoHall, tbl("C", 50, 50)];
    expect(resolveTwinFeatures(covered, null).danceFloor).toBeNull();
  });
  it("no fallback stage printed over a venue top feature (Garden)", () => {
    const coveredArea: HallFeature = { label: "COVERED AREA", x0: 35, x1: 65, y0: 2, y1: 9 };
    const r = resolveTwinFeatures(photoHall, [coveredArea, entrance]);
    expect(r.stage).toBeNull();
    expect(r.extras).toEqual([coveredArea]);
  });
  it("row halls never get a dance floor", () => {
    const rows = [{ ...tbl("A", 50, 30), kind: "row" as const }];
    const dance: HallFeature = { label: "DANCE FLOOR", x0: 40, x1: 60, y0: 40, y1: 60 };
    expect(resolveTwinFeatures(rows, [stage, dance]).danceFloor).toBeNull();
  });
  it("3D scene consumes the resolver, never its own dance rule", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "src/components/hall3d/Hall3D.tsx"), "utf8");
    expect(src).toContain("resolveTwinFeatures");
    expect(src).not.toContain("tableOverlapsDanceFloor");
  });
});

describe("enter-with-eyes + see-from-your-seat poses", () => {
  it("door pose stands at the entrance, eye-level, looking at the stage", () => {
    const p = doorViewPose(entrance, stage);
    // Eye a step above the lintel (1.375) — the old pin asserted
    // y>4 under this same "eye-level" name, encoding the
    // doll's-house overview as the contract (see
    // tests/hall-door-viewpoint.test.ts).
    expect(p.position[1]).toBeGreaterThan(2.2);
    expect(p.position[1]).toBeLessThan(3.0);
    expect(p.position[2]).toBeGreaterThan(5); // near end (entrance)
    expect(p.position[2]).toBeLessThan(6.6); // inside the threshold, not behind the doors
    expect(p.target[2]).toBeLessThan(p.position[2] - 4); // gaze down the hall to the stage end
    expect(p.position[0]).toBeGreaterThan(1.0); // door corner, not centre elevation
    expect(p.position[0]).toBeLessThanOrEqual(4.2);
  });
  it("seat pose sits at the guest's seat looking toward the stage", () => {
    const p = seatViewPose({ x: -3, z: 2 }, stage);
    expect(p.position[0]).toBeCloseTo(-3);
    expect(p.position[2]).toBeGreaterThan(2);
    expect(p.target[2]).toBeLessThan(p.position[2]);
  });
  it("whole-hall pose is the isometric overview (reversible D-HT3)", () => {
    const p = wholeHallPose();
    expect(p.position[1]).toBeGreaterThan(10);
    expect(p.target).toEqual([0, 0, 0]);
  });
});

describe("locked-edit consequence plan", () => {
  const current: TableSpec[] = [
    { label: "T-01", kind: "round", x: 25, y: 30, vip: false, seats: 10 },
    { label: "T-02", kind: "round", x: 75, y: 30, vip: false, seats: 10 },
  ];
  const booked = [
    { guestId: "g1", guestName: "Sara", tableLabel: "T-01", seatLabel: "3", meal: "Chicken" },
    { guestId: "g2", guestName: "Omar", tableLabel: "T-02", seatLabel: "1", meal: "Beef" },
    { guestId: "g3", guestName: "Lina", tableLabel: "T-02", seatLabel: "2", meal: "Chicken" },
  ];
  it("names who keeps, who is released, and print/catering/door impact", () => {
    const next: TableSpec[] = [
      { label: "T-01", kind: "round", x: 30, y: 30, vip: false, seats: 10 },
    ];
    const plan = planLayoutConsequences(current, next, booked);
    expect(plan.kept.map((b) => b.guestName)).toEqual(["Sara"]);
    expect(plan.released.map((b) => b.guestName)).toEqual(["Omar", "Lina"]);
    expect(plan.capacityBefore).toBe(20);
    expect(plan.capacityAfter).toBe(10);
    expect(plan.tablesRemoved).toEqual(["T-02"]);
    expect(plan.tablesMoved).toEqual(["T-01"]);
    // Place cards: released guests + kept guests on moved tables.
    expect(plan.placeCardsToReprint).toBe(3);
    expect(plan.cateringReleased).toEqual({ Beef: 1, Chicken: 1 });
    expect(plan.doorReleased).toBe(2);
  });
  it("identical layout releases nobody", () => {
    const plan = planLayoutConsequences(current, current, booked);
    expect(plan.released).toEqual([]);
    expect(plan.placeCardsToReprint).toBe(0);
  });
});

import { useTempDb } from "./setup";
import { saveGuests, getGuestById } from "@/features/guests";
import { createEvent } from "@/features/events";
import {
  DEFAULT_HALL_SPEC, DEFAULT_VENUES, confirmBooking, createCustomVenue,
  generateLayout, holdSeat, listSeats, listTables,
  previewVenueLayout, restoreVenueLayout, updateVenueLayout,
} from "@/features/seating";

await useTempDb();

describe("locked edit preview + undo (integration)", () => {
  it("preview names the released guest without writing; undo restores seat + status", async () => {
    const venue = await createCustomVenue({
      name: `Fidelity Hall ${Date.now()}`,
      layout: generateLayout(DEFAULT_HALL_SPEC).tables,
      theme: DEFAULT_VENUES[0].theme,
      photo: null,
    });
    const event = await createEvent({
      name: `Fidelity ${Date.now()}`, date: "2027-03-12T19:00:00",
      venueId: venue.id,
    });
    const [guest] = await saveGuests(event.id, [{ name: "Undo Guest", partySize: 1 }]);
    const seat = (await listSeats(event.id)).find((s) => s.status === "FREE")!;
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat", null);

    const tables = await listTables(event.id);
    const seats = await listSeats(event.id);
    const smaller = tables
      .filter((t) => t.label !== seat.tableLabel)
      .map((t) => ({
        label: t.label, kind: t.kind as "round" | "long", x: t.x, y: t.y,
        vip: t.vip,
        seats: seats.filter((s) => s.tableLabel === t.label).length,
      }));

    const { consequences, currentLayout } =
      await previewVenueLayout(event.id, smaller);
    expect(consequences.released.map((b) => b.guestName)).toEqual(["Undo Guest"]);
    expect(consequences.cateringReleased).toEqual({ Meat: 1 });
    // Preview wrote nothing: still booked, still confirmed.
    expect((await getGuestById(guest.id))?.status).toBe("CONFIRMED");
    expect((await listSeats(event.id)).filter((s) => s.status === "BOOKED"))
      .toHaveLength(1);

    const applied = await updateVenueLayout(event.id, smaller, { confirmLocked: true });
    expect(applied.released.map((b) => b.guestName)).toEqual(["Undo Guest"]);
    expect((await getGuestById(guest.id))?.status).toBe("INVITED");

    const { restored } = await restoreVenueLayout(
      event.id, currentLayout, applied.released,
    );
    expect(restored).toEqual([{ guestId: guest.id, guestName: "Undo Guest" }]);
    expect((await getGuestById(guest.id))?.status).toBe("CONFIRMED");
    const back = (await listSeats(event.id)).find(
      (s) => s.tableLabel === seat.tableLabel && s.label === seat.label,
    );
    expect(back?.status).toBe("BOOKED");
    expect(back?.bookedByGuestId).toBe(guest.id);
  });
});
