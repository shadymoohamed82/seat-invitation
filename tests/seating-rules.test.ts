/**
 * v2.7 — seating rules (graded rules engine): CRUD, conflicts,
 * must_apart sync with keep_apart, evaluation warnings, and
 * must_together units in suggestions.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { listSeats } from "@/lib/events";
import { saveGuests } from "@/lib/guests";
import {
  addSeatingRule,
  evaluateSeatingRules,
  listSeatingRules,
  mustSitWith,
  removeSeatingRule,
} from "@/lib/seating-rules";
import { keptApartFrom } from "@/lib/keep-apart";
import { assignSeatToGuest as assign, suggestSeating, unassignSeat } from "@/lib/booking";

useTempDb();

function setup() {
  const event = makeEvent(`Rules ${Date.now()}-${Math.random()}`);
  const [a, b, c] = saveGuests(event.id, [
    { name: "Alpha", partySize: 1, group: "Team A" },
    { name: "Beta", partySize: 1, group: "Team A" },
    { name: "Gamma", partySize: 1 },
  ]);
  return { event, a, b, c };
}

describe("seating rules", () => {
  it("adds, lists and removes rules; duplicates and self-pairs are refused", () => {
    const { event, a, b } = setup();
    const rule = addSeatingRule(event.id, "must_together", a.id, b.id, "Same team");
    expect(rule.guestAName).toBe("Alpha");
    expect(rule.guestBName).toBe("Beta");
    expect(listSeatingRules(event.id)).toHaveLength(1);
    expect(mustSitWith(event.id, a.id)).toEqual([b.id]);
    expect(() => addSeatingRule(event.id, "must_together", b.id, a.id)).toThrow(/already exists/);
    expect(() => addSeatingRule(event.id, "must_together", a.id, a.id)).toThrow(/themselves/);
    expect(removeSeatingRule(event.id, rule.id)).toBe(true);
    expect(listSeatingRules(event.id)).toHaveLength(0);
    expect(removeSeatingRule(event.id, rule.id)).toBe(false);
  });

  it("must_together and must_apart are mutually exclusive for a pair", () => {
    const { event, a, b } = setup();
    addSeatingRule(event.id, "must_together", a.id, b.id);
    expect(() => addSeatingRule(event.id, "must_apart", a.id, b.id)).toThrow(/remove it first/);
  });

  it("must_apart writes a keep_apart row, and removing the rule removes it", () => {
    const { event, a, b } = setup();
    const rule = addSeatingRule(event.id, "must_apart", a.id, b.id);
    expect(keptApartFrom(event.id, a.id)).toEqual([b.id]);
    expect(removeSeatingRule(event.id, rule.id)).toBe(true);
    expect(keptApartFrom(event.id, a.id)).toEqual([]);
  });

  it("vip_near_stage names one guest only, and duplicates are refused", () => {
    const { event, a, b } = setup();
    const rule = addSeatingRule(event.id, "vip_near_stage", a.id, null);
    expect(rule.guestBId).toBe(null);
    expect(() => addSeatingRule(event.id, "vip_near_stage", a.id, b.id)).toThrow(/one guest only/);
    expect(() => addSeatingRule(event.id, "vip_near_stage", a.id, null)).toThrow(/already has/);
  });

  it("evaluation warns when must_together guests sit at different tables, and stays silent when they sit together", () => {
    const { event, a, b } = setup();
    addSeatingRule(event.id, "must_together", a.id, b.id);
    const seats = listSeats(event.id);
    const table1 = seats.find((s) => s.tableLabel === "T-01")!;
    const table2 = seats.find((s) => s.tableLabel === "T-02")!;
    assign(event.id, a.id, table1.id);
    assign(event.id, b.id, table2.id);
    const warnings = evaluateSeatingRules(event.id);
    expect(warnings).toHaveLength(1);
    expect(warnings[0].severity).toBe("hard");
    expect(warnings[0].message).toMatch(/must sit together/);
    // Move Beta onto Alpha's table — free the old seat first (assign
    // books an additional seat; it does not move the old booking).
    unassignSeat(event.id, table2.id);
    assign(event.id, b.id, seats.find((s) => s.tableLabel === "T-01" && s.id !== table1.id)!.id);
    expect(evaluateSeatingRules(event.id)).toHaveLength(0);
  });

  it("evaluation warns when a VIP-near-stage guest sits at the back", () => {
    const { event, a } = setup();
    addSeatingRule(event.id, "vip_near_stage", a.id, null);
    const seats = listSeats(event.id);
    const backTable = seats.filter((s) => s.tableLabel === "T-10")[0];
    assign(event.id, a.id, backTable.id);
    const warnings = evaluateSeatingRules(event.id);
    expect(warnings).toHaveLength(1);
    expect(warnings[0].severity).toBe("soft");
    expect(warnings[0].message).toMatch(/near the stage/);
  });

  it("suggestions seat must_together guests as one unit even without a shared group", () => {
    const event = makeEvent(`Rules Suggest ${Date.now()}-${Math.random()}`);
    const [a, b] = saveGuests(event.id, [
      { name: "Solo One", partySize: 3 },
      { name: "Solo Two", partySize: 3 },
    ]);
    addSeatingRule(event.id, "must_together", a.id, b.id);
    const suggestions = suggestSeating(event.id);
    const tableA = suggestions.find((s) => s.guestId === a.id)?.tableLabel;
    const tableB = suggestions.find((s) => s.guestId === b.id)?.tableLabel;
    expect(tableA).toBeDefined();
    expect(tableA).toBe(tableB);
  });
});
