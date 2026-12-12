/**
 * v2.7 — seating rules (graded rules engine): CRUD, conflicts,
 * must_apart sync with keep_apart, evaluation warnings, and
 * must_together units in suggestions.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { listSeats } from "@/features/seating";
import { saveGuests } from "@/features/guests";
import {
  addSeatingRule,
  evaluateSeatingRules,
  listSeatingRules,
  mustSitWith,
  removeSeatingRule,
} from "@/features/seating";
import { keptApartFrom } from "@/features/seating";
import {
  assignSeatToGuest as assign,
  suggestSeating,
  unassignSeat,
} from "@/features/seating";
import { BookingError } from "@/lib/error-codes";
import { handleError } from "@/lib/api";

await useTempDb();

async function setup() {
  const event = await makeEvent(`Rules ${Date.now()}-${Math.random()}`);
  const [a, b, c] = await saveGuests(event.id, [
    { name: "Alpha", partySize: 1, group: "Team A" },
    { name: "Beta", partySize: 1, group: "Team A" },
    { name: "Gamma", partySize: 1 },
  ]);
  return { event, a, b, c };
}

describe("seating rules", () => {
  it("adds, lists and removes rules; duplicates and self-pairs are refused", async () => {
    const { event, a, b } = await setup();
    const rule = await addSeatingRule(event.id, "must_together", a.id, b.id, "Same team");
    expect(rule.guestAName).toBe("Alpha");
    expect(rule.guestBName).toBe("Beta");
    expect(await listSeatingRules(event.id)).toHaveLength(1);
    expect(await mustSitWith(event.id, a.id)).toEqual([b.id]);
    await expect(addSeatingRule(event.id, "must_together", b.id, a.id)).rejects.toThrow(/already exists/);
    await expect(addSeatingRule(event.id, "must_together", a.id, a.id)).rejects.toThrow(/themselves/);
    expect(await removeSeatingRule(event.id, rule.id)).toBe(true);
    expect(await listSeatingRules(event.id)).toHaveLength(0);
    expect(await removeSeatingRule(event.id, rule.id)).toBe(false);
  });

  it("must_together and must_apart are mutually exclusive for a pair", async () => {
    const { event, a, b } = await setup();
    await addSeatingRule(event.id, "must_together", a.id, b.id);
    await expect(addSeatingRule(event.id, "must_apart", a.id, b.id)).rejects.toThrow(/remove it first/);
  });

  it("a contradiction throws BookingError RULE_CONFLICT and handleError answers 409 with the reason (Wave 4 D2)", async () => {
    const { event, a, b } = await setup();
    await addSeatingRule(event.id, "must_together", a.id, b.id);
    let caught: unknown;
    try {
      await addSeatingRule(event.id, "must_apart", a.id, b.id);
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(BookingError);
    expect((caught as BookingError).code).toBe("RULE_CONFLICT");
    expect((caught as Error).message).toMatch(/must together rule — remove it first/);
    const res = handleError(caught);
    expect(res.status).toBe(409);
    const data = (await res.json()) as Record<string, unknown>;
    expect(data.code).toBe("RULE_CONFLICT");
    expect(data.error).toMatch(/must together rule — remove it first/);
  });

  it("must_apart writes a keep_apart row, and removing the rule removes it", async () => {
    const { event, a, b } = await setup();
    const rule = await addSeatingRule(event.id, "must_apart", a.id, b.id);
    expect(await keptApartFrom(event.id, a.id)).toEqual([b.id]);
    expect(await removeSeatingRule(event.id, rule.id)).toBe(true);
    expect(await keptApartFrom(event.id, a.id)).toEqual([]);
  });

  it("vip_near_stage names one guest only, and duplicates are refused", async () => {
    const { event, a, b } = await setup();
    const rule = await addSeatingRule(event.id, "vip_near_stage", a.id, null);
    expect(rule.guestBId).toBe(null);
    await expect(addSeatingRule(event.id, "vip_near_stage", a.id, b.id)).rejects.toThrow(/one guest only/);
    await expect(addSeatingRule(event.id, "vip_near_stage", a.id, null)).rejects.toThrow(/already has/);
  });

  it("evaluation warns when must_together guests sit at different tables, and stays silent when they sit together", async () => {
    const { event, a, b } = await setup();
    await addSeatingRule(event.id, "must_together", a.id, b.id);
    const seats = await listSeats(event.id);
    const table1 = seats.find((s) => s.tableLabel === "T-01")!;
    const table2 = seats.find((s) => s.tableLabel === "T-02")!;
    await assign(event.id, a.id, table1.id);
    await assign(event.id, b.id, table2.id);
    const warnings = await evaluateSeatingRules(event.id);
    expect(warnings).toHaveLength(1);
    expect(warnings[0].severity).toBe("hard");
    expect(warnings[0].message).toMatch(/must sit together/);
    // Move Beta onto Alpha's table — free the old seat first (assign
    // books an additional seat; it does not move the old booking).
    await unassignSeat(event.id, table2.id);
    await assign(event.id, b.id, seats.find((s) => s.tableLabel === "T-01" && s.id !== table1.id)!.id);
    expect(await evaluateSeatingRules(event.id)).toHaveLength(0);
  });

  it("evaluation warns when a VIP-near-stage guest sits at the back", async () => {
    const { event, a } = await setup();
    await addSeatingRule(event.id, "vip_near_stage", a.id, null);
    const seats = await listSeats(event.id);
    const backTable = seats.filter((s) => s.tableLabel === "T-10")[0];
    await assign(event.id, a.id, backTable.id);
    const warnings = await evaluateSeatingRules(event.id);
    expect(warnings).toHaveLength(1);
    expect(warnings[0].severity).toBe("soft");
    expect(warnings[0].message).toMatch(/near the stage/);
  });

  it("suggestions seat must_together guests as one unit even without a shared group", async () => {
    const event = await makeEvent(`Rules Suggest ${Date.now()}-${Math.random()}`);
    const [a, b] = await saveGuests(event.id, [
      { name: "Solo One", partySize: 3 },
      { name: "Solo Two", partySize: 3 },
    ]);
    await addSeatingRule(event.id, "must_together", a.id, b.id);
    const suggestions = await suggestSeating(event.id);
    const tableA = suggestions.find((s) => s.guestId === a.id)?.tableLabel;
    const tableB = suggestions.find((s) => s.guestId === b.id)?.tableLabel;
    expect(tableA).toBeDefined();
    expect(tableA).toBe(tableB);
  });
});
