/**
 * REC-3C — assignment / swap / rules / suggest / evaluate / repoint
 * sibling-path defects. Each test was written fail-first against
 * base f887052: the path named in the test disagreed with the rule
 * its sibling path already enforced.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { getDb, rows } from "@/lib/db";
import { createEvent, updateEventSettings, assignTableSection } from "@/features/events";
import { getGuestById, saveGuests } from "@/features/guests";
import {
  addKeepApart,
  addSeatingRule,
  assignSeatToGuest,
  createCustomVenue,
  DEFAULT_HALL_SPEC,
  DEFAULT_VENUES,
  evaluateSeatingRules,
  generateLayout,
  keptApartFrom,
  listKeepApart,
  listSeatingRules,
  listSeats,
  listTables,
  removeKeepApart,
  suggestSeating,
  swapGuestSeats,
  updateVenueLayout,
} from "@/features/seating";
import { validateHallSections } from "@/lib/shared/hall-sections";

await useTempDb();

const SECTIONS = [
  { id: "men", labelEn: "Men's hall", labelAr: "قاعة الرجال", startsAt: "2027-03-12T20:00:00", gateEn: "East gate", gateAr: "البوابة الشرقية", noteEn: "", noteAr: "" },
  { id: "women", labelEn: "Women's hall", labelAr: "قاعة النساء", startsAt: "2027-03-12T21:30:00", gateEn: "West gate", gateAr: "البوابة الغربية", noteEn: "", noteAr: "" },
] as const;

async function bookingMeals(eventId: string) {
  return rows<{ guest_id: string; meal: string | null }>(
    await (await getDb())
      .prepare(
        `SELECT b.guest_id, b.meal FROM bookings b
         JOIN seats s ON s.id = b.seat_id AND s.event_id = ?
         ORDER BY b.guest_id`,
      )
      .all(eventId),
  );
}

describe("REC-3C seating operations", () => {
  it("swap keeps each guest's own meal — only the seats change hands", async () => {
    const event = await makeEvent(`SwapMeal ${Date.now()}`);
    const [a, b] = await saveGuests(event.id, [
      { name: "Chicken Guest", partySize: 1 },
      { name: "Fish Guest", partySize: 1 },
    ]);
    const seats = await listSeats(event.id);
    const seatA = seats.find((s) => s.tableLabel === "T-03")!;
    const seatB = seats.find((s) => s.tableLabel === "T-04")!;
    await assignSeatToGuest(event.id, a.id, seatA.id);
    await assignSeatToGuest(event.id, b.id, seatB.id);
    const db = await getDb();
    await db.prepare(`UPDATE bookings SET meal = 'Chicken' WHERE guest_id = ?`).run(a.id);
    await db.prepare(`UPDATE bookings SET meal = 'Fish' WHERE guest_id = ?`).run(b.id);
    await db.prepare(`UPDATE guests SET meal = 'Chicken' WHERE id = ?`).run(a.id);
    await db.prepare(`UPDATE guests SET meal = 'Fish' WHERE id = ?`).run(b.id);

    await swapGuestSeats(event.id, a.id, b.id);

    const after = await listSeats(event.id);
    expect(after.find((s) => s.id === seatA.id)?.bookedByGuestId).toBe(b.id);
    expect(after.find((s) => s.id === seatB.id)?.bookedByGuestId).toBe(a.id);
    const meals = new Map((await bookingMeals(event.id)).map((m) => [m.guest_id, m.meal]));
    expect(meals.get(a.id)).toBe("Chicken");
    expect(meals.get(b.id)).toBe("Fish");
  });

  it("plain assign never demotes a VIP and clears the waitlist flag (promotion is honest)", async () => {
    const event = await makeEvent(`VipWait ${Date.now()}`);
    const [g] = await saveGuests(event.id, [{ name: "Vip Guest", partySize: 2 }]);
    const seats = (await listSeats(event.id)).filter((s) => s.tableLabel === "T-03");
    await assignSeatToGuest(event.id, g.id, seats[0].id, { vip: true });
    expect((await getGuestById(g.id))?.isVip).toBe(true);
    await (await getDb())
      .prepare(`UPDATE guests SET waitlist_at = ? WHERE id = ?`)
      .run("2027-03-01T10:00:00.000Z", g.id);

    // Bulk/suggestion-style assign of the second seat: no vip flag.
    await assignSeatToGuest(event.id, g.id, seats[1].id);

    const after = await getGuestById(g.id);
    expect(after?.isVip).toBe(true);
    expect(after?.waitlistAt).toBeNull();
  });

  it("must_together and keep-apart cannot contradict via either sibling write path", async () => {
    const event = await makeEvent(`RuleClash ${Date.now()}`);
    const [a, b, c] = await saveGuests(event.id, [
      { name: "Alpha", partySize: 1 },
      { name: "Beta", partySize: 1 },
      { name: "Gamma", partySize: 1 },
    ]);
    await addSeatingRule(event.id, "must_together", a.id, b.id);
    await expect(addKeepApart(event.id, a.id, b.id)).rejects.toThrow(/must together|remove it first/);
    expect(await keptApartFrom(event.id, a.id)).toEqual([]);

    await addKeepApart(event.id, a.id, c.id);
    await expect(addSeatingRule(event.id, "must_together", c.id, a.id)).rejects.toThrow(
      /kept apart|must apart|remove it first/,
    );
    expect((await listSeatingRules(event.id)).filter((r) => r.kind === "must_together")).toHaveLength(1);
  });

  it("removing keep-apart also removes the paired must_apart rule — the tables never drift", async () => {
    const event = await makeEvent(`RuleDrift ${Date.now()}`);
    const [a, b] = await saveGuests(event.id, [
      { name: "Alpha", partySize: 1 },
      { name: "Beta", partySize: 1 },
    ]);
    await addSeatingRule(event.id, "must_apart", a.id, b.id);
    const [keepApart] = await listKeepApart(event.id);
    expect(keepApart).toBeTruthy();

    expect(await removeKeepApart(event.id, keepApart.id)).toBe(true);

    expect(await keptApartFrom(event.id, a.id)).toEqual([]);
    expect(await listSeatingRules(event.id)).toEqual([]);
  });

  it("suggestions respect the separated hall and never suggest a hall for an unassigned guest", async () => {
    const event = await makeEvent(`SuggestHall ${Date.now()}`);
    await updateEventSettings(event.id, { hallSections: validateHallSections(SECTIONS) });
    const tables = await listTables(event.id);
    const womenTable = tables[tables.length - 1];
    for (const t of tables) {
      await assignTableSection(event.id, t.id, t.id === womenTable.id ? "women" : "men");
    }
    const [woman, unassigned] = await saveGuests(event.id, [
      { name: "Noura", partySize: 1, sectionId: "women" },
      { name: "No Hall Yet", partySize: 1 },
    ]);

    const suggestions = await suggestSeating(event.id);

    const hers = suggestions.find((s) => s.guestId === woman.id);
    // VIP tables are never suggested; if the last table is VIP the
    // honest answer is no suggestion rather than a men's-hall one.
    if (!womenTable.vip) {
      expect(hers?.tableLabel).toBe(womenTable.label);
    } else {
      expect(hers).toBeUndefined();
    }
    expect(suggestions.find((s) => s.guestId === unassigned.id)).toBeUndefined();
  });

  it("evaluation sees every table a split party sits at, not just the last one", async () => {
    const event = await makeEvent(`EvalSplit ${Date.now()}`);
    const [a, b] = await saveGuests(event.id, [
      { name: "Split Party", partySize: 2 },
      { name: "Partner", partySize: 1 },
    ]);
    const seats = await listSeats(event.id);
    const t3 = seats.filter((s) => s.tableLabel === "T-03");
    const t4 = seats.find((s) => s.tableLabel === "T-04")!;
    await assignSeatToGuest(event.id, a.id, t3[0].id);
    await assignSeatToGuest(event.id, a.id, t4.id);
    await assignSeatToGuest(event.id, b.id, t3[1].id);

    await addSeatingRule(event.id, "must_together", a.id, b.id);
    expect(await evaluateSeatingRules(event.id)).toEqual([]);
  });

  it("evaluation flags must_apart when a split party shares any table with the other guest", async () => {
    const event = await makeEvent(`EvalApart ${Date.now()}`);
    const [a, b] = await saveGuests(event.id, [
      { name: "Split Party", partySize: 2 },
      { name: "Kept Apart", partySize: 1 },
    ]);
    await addSeatingRule(event.id, "must_apart", a.id, b.id);
    const seats = await listSeats(event.id);
    const t3 = seats.filter((s) => s.tableLabel === "T-03");
    const t4 = seats.find((s) => s.tableLabel === "T-04")!;
    // Host assign refuses keep-apart, so seat them apart first, then
    // move the split party's second seat onto B's table directly —
    // the state evaluation exists to catch (e.g. after a layout edit).
    await assignSeatToGuest(event.id, a.id, t4.id);
    await assignSeatToGuest(event.id, b.id, t3[1].id);
    const db = await getDb();
    await db
      .prepare(`UPDATE seats SET status = 'BOOKED', booked_by_guest_id = ? WHERE id = ?`)
      .run(a.id, t3[0].id);
    const { newId } = await import("@/lib/tokens");
    await db
      .prepare(`INSERT INTO bookings (id, guest_id, seat_id, meal, created_at, event_id) VALUES (?, ?, ?, NULL, ?, ?)`)
      .run(newId(), a.id, t3[0].id, new Date().toISOString(), event.id);

    const warnings = await evaluateSeatingRules(event.id);
    expect(warnings).toHaveLength(1);
    expect(warnings[0].severity).toBe("hard");
    expect(warnings[0].message).toMatch(/must not share a table/);
  });

  it("layout edit releasing an ARRIVED guest's seat never un-arrives them; CONFIRMED returns to INVITED", async () => {
    const layout = generateLayout(DEFAULT_HALL_SPEC).tables;
    const venue = await createCustomVenue({
      name: `Repoint Hall ${Date.now()}`,
      layout,
      theme: DEFAULT_VENUES[0].theme,
      photo: null,
    });
    const event = await createEvent({
      name: `Repoint ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: venue.id,
    });
    const [arrived, confirmed] = await saveGuests(event.id, [
      { name: "Already Inside", partySize: 1 },
      { name: "Confirmed Guest", partySize: 1 },
    ]);
    const seats = await listSeats(event.id);
    const arrivedSeat = seats.find((s) => s.tableLabel === "T-03")!;
    const confirmedSeat = seats.find((s) => s.tableLabel === "T-04")!;
    await assignSeatToGuest(event.id, arrived.id, arrivedSeat.id);
    await assignSeatToGuest(event.id, confirmed.id, confirmedSeat.id);
    const db = await getDb();
    await db.prepare(`UPDATE guests SET status = 'ARRIVED' WHERE id = ?`).run(arrived.id);
    await db.prepare(`UPDATE guests SET status = 'CONFIRMED' WHERE id = ?`).run(confirmed.id);

    const smaller = layout.filter((t) => t.label !== "T-03" && t.label !== "T-04");
    const result = await updateVenueLayout(event.id, smaller, { confirmLocked: true });

    expect(result.moved.map((m) => m.guestId).sort()).toEqual([arrived.id, confirmed.id].sort());
    expect((await getGuestById(arrived.id))?.status).toBe("ARRIVED");
    expect((await getGuestById(confirmed.id))?.status).toBe("INVITED");
  });
});
