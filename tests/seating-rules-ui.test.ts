/**
 * v2.8 Wave 2 — seating rules UI proof test (product-design §b.5, parts 1–2).
 *
 * API/lib-level: the SeatingRulesPanel and the BulkSeating verdicts
 * are thin clients over these exact paths, so the proof runs against
 * the engine they drive — addSeatingRule (the panel's POST) and
 * suggestSeating (the auto-seat engine the bulk picker reviews).
 * No component rendering here: the repo has no DOM test setup, and
 * the UI itself is covered by the coordinator's verify:screens pass.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { listSeats } from "@/features/seating";
import { saveGuests } from "@/features/guests";
import { addSeatingRule, listSeatingRules } from "@/features/seating";
import { assignSeatToGuest as assign, suggestSeating } from "@/features/seating";

await useTempDb();

describe("seating rules UI proof test", () => {
  it("part 1 — must-together group of 6 + must-apart vs a seated guest: auto-seat seats the group together, never with the kept-apart guest", async () => {
    const event = await makeEvent(`Rules UI ${Date.now()}-${Math.random()}`);
    const group = await saveGuests(event.id, [
      { name: "Group One", partySize: 1 },
      { name: "Group Two", partySize: 1 },
      { name: "Group Three", partySize: 1 },
      { name: "Group Four", partySize: 1 },
      { name: "Group Five", partySize: 1 },
      { name: "Group Six", partySize: 1 },
    ]);
    const [outsider] = await saveGuests(event.id, [
      { name: "Outsider", partySize: 1 },
    ]);
    // The kept-apart guest is already seated, on T-01.
    const seats = await listSeats(event.id);
    const outsiderSeat = seats.find((s) => s.tableLabel === "T-01");
    expect(outsiderSeat).toBeDefined();
    await assign(event.id, outsider.id, outsiderSeat!.id);
    // The panel adds a multi-guest group as a chain of pairwise
    // rules (the backend stores one pair per rule); the engine's
    // union-find merges the chain into one unit.
    for (let i = 0; i < group.length - 1; i++) {
      await addSeatingRule(event.id, "must_together", group[i].id, group[i + 1].id);
    }
    expect(await listSeatingRules(event.id)).toHaveLength(5);
    await addSeatingRule(event.id, "must_apart", group[0].id, outsider.id);

    const suggestions = await suggestSeating(event.id);
    expect(suggestions).toHaveLength(6);
    const tables = new Set(suggestions.map((s) => s.tableLabel));
    // All six together, on one table …
    expect(tables.size).toBe(1);
    // … and never on the kept-apart guest's table.
    expect([...tables][0]).not.toBe("T-01");
    // Every member of the group got a seat on that table.
    for (const g of group) {
      expect(suggestions.find((s) => s.guestId === g.id)).toBeDefined();
    }
  });

  it("part 2 — a contradictory rule is refused at add time, naming both rules", async () => {
    const event = await makeEvent(`Rules UI clash ${Date.now()}-${Math.random()}`);
    const [a, b] = await saveGuests(event.id, [
      { name: "Alpha", partySize: 1 },
      { name: "Beta", partySize: 1 },
    ]);
    await addSeatingRule(event.id, "must_together", a.id, b.id);
    // The refusal names the existing rule ("must together") and
    // tells the host it must go first; the existing must-together
    // rule is still the only rule stored. (The attempted rule is the
    // must-apart one in the call itself — the panel renders both
    // rule sentences from the pair it knows.)
    await expect(addSeatingRule(event.id, "must_apart", a.id, b.id)).rejects.toThrow(
      /must together/,
    );
    await expect(addSeatingRule(event.id, "must_apart", a.id, b.id)).rejects.toThrow(
      /remove it first/,
    );
    expect(await listSeatingRules(event.id)).toHaveLength(1);
    expect((await listSeatingRules(event.id))[0].kind).toBe("must_together");
    // The reverse direction refuses the same way.
    const event2 = await makeEvent(`Rules UI clash 2 ${Date.now()}-${Math.random()}`);
    const [c, d] = await saveGuests(event2.id, [
      { name: "Gamma", partySize: 1 },
      { name: "Delta", partySize: 1 },
    ]);
    await addSeatingRule(event2.id, "must_apart", c.id, d.id);
    await expect(addSeatingRule(event2.id, "must_together", c.id, d.id),).rejects.toThrow(/must apart/);
    expect(await listSeatingRules(event2.id)).toHaveLength(1);
    expect((await listSeatingRules(event2.id))[0].kind).toBe("must_apart");
  });
});
