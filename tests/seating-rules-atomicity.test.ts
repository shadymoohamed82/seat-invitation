/**
 * Seating-rules atomicity + tenant-scoped name joins (Lane A).
 *
 * Root causes pinned here (fail-first):
 * - addSeatingRule / addKeepApart were check-then-insert with no
 *   transaction or lock, so concurrent adds could both pass the
 *   duplicate / opposite-kind check and insert two rows (or a
 *   must_together + must_apart contradiction).
 * - A must_apart rule inserted its seating_rules row first, then
 *   synced keep_apart in a swallowed catch: an enforcement failure
 *   left a displayed rule that no seating path enforced.
 * - removeSeatingRule deleted the rule, then the paired keep_apart
 *   row separately: a failure between them drifted the two tables.
 * - listSeatingRules / listKeepApart joined guests by id only, so a
 *   corrupt cross-event row surfaced another event's guest name
 *   (same class as the seat-pick tenant leak).
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { getDb } from "@/lib/db";
import { BookingError } from "@/lib/error-codes";
import { saveGuests } from "@/features/guests";
import {
  addKeepApart,
  addSeatingRule,
  keptApartFrom,
  listKeepApart,
  listSeatingRules,
  removeSeatingRule,
} from "@/features/seating";

await useTempDb();

const uniq = () => `${Date.now()}-${Math.random()}`;

async function setupPair(label: string) {
  const event = await makeEvent(`${label} ${uniq()}`);
  const [a, b] = await saveGuests(event.id, [
    { name: "Local Alpha", partySize: 1 },
    { name: "Local Beta", partySize: 1 },
  ]);
  return { event, a, b };
}

describe("seating rules atomicity", () => {
  it("concurrent duplicate adds land exactly one row (rule and keep-apart)", async () => {
    const { event, a, b } = await setupPair("RulesRaceDup");
    const ruleResults = await Promise.allSettled(
      Array.from({ length: 8 }, (_, i) =>
        i % 2 === 0
          ? addSeatingRule(event.id, "must_together", a.id, b.id)
          : addSeatingRule(event.id, "must_together", b.id, a.id),
      ),
    );
    expect(ruleResults.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of ruleResults) {
      if (r.status === "rejected") expect(String(r.reason)).toMatch(/already exists/);
    }
    expect(await listSeatingRules(event.id)).toHaveLength(1);

    // REC-3C: a second pair for the keep-apart race — the first
    // pair now holds must_together, and keep-apart over it is a
    // RULE_CONFLICT on every write path, not a duplicate race.
    const [c, d] = await saveGuests(event.id, [
      { name: "Local Gamma", partySize: 1 },
      { name: "Local Delta", partySize: 1 },
    ]);
    const keepResults = await Promise.allSettled(
      Array.from({ length: 8 }, (_, i) =>
        i % 2 === 0
          ? addKeepApart(event.id, c.id, d.id)
          : addKeepApart(event.id, d.id, c.id),
      ),
    );
    expect(keepResults.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of keepResults) {
      if (r.status === "rejected") expect(String(r.reason)).toMatch(/already kept apart/);
    }
    expect(await listKeepApart(event.id)).toHaveLength(1);
  });

  it("concurrent opposing rule kinds: one wins, the other gets RULE_CONFLICT", async () => {
    const { event, a, b } = await setupPair("RulesRaceOppose");
    const results = await Promise.allSettled([
      addSeatingRule(event.id, "must_together", a.id, b.id),
      addSeatingRule(event.id, "must_apart", a.id, b.id),
    ]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const reason = (rejected[0] as PromiseRejectedResult).reason;
    expect(reason).toBeInstanceOf(BookingError);
    expect((reason as BookingError).code).toBe("RULE_CONFLICT");

    const rules = await listSeatingRules(event.id);
    expect(rules).toHaveLength(1);
    // Enforcement matches the surviving rule exactly: must_apart is
    // enforced via keep_apart, must_together leaves no keep_apart row.
    if (rules[0].kind === "must_apart") {
      expect(await keptApartFrom(event.id, a.id)).toEqual([b.id]);
    } else {
      expect(rules[0].kind).toBe("must_together");
      expect(await keptApartFrom(event.id, a.id)).toEqual([]);
    }
  });

  it("a corrupt cross-event row reads as Removed guest and never leaks the foreign name", async () => {
    const { event, a } = await setupPair("RulesScopeA");
    const eventB = await makeEvent(`RulesScopeB ${uniq()}`);
    const [foreign] = await saveGuests(eventB.id, [
      { name: "Foreign Secret Name", partySize: 1 },
    ]);
    const db = await getDb();
    await db.prepare("PRAGMA foreign_keys = OFF").run();
    try {
      await db
        .prepare(
          `INSERT INTO seating_rules (id, event_id, kind, guest_a_id, guest_b_id, note, created_at)
           VALUES (?, ?, 'must_together', ?, ?, NULL, ?)`,
        )
        .run(`corrupt-rule-${uniq()}`, event.id, foreign.id, a.id, new Date().toISOString());
      await db
        .prepare(
          `INSERT INTO keep_apart (id, event_id, guest_a_id, guest_b_id) VALUES (?, ?, ?, ?)`,
        )
        .run(`corrupt-keep-${uniq()}`, event.id, foreign.id, a.id);
    } finally {
      await db.prepare("PRAGMA foreign_keys = ON").run();
    }

    const rules = await listSeatingRules(event.id);
    expect(rules).toHaveLength(1);
    expect(rules[0].guestAName).toBe("Removed guest");
    expect(rules[0].guestBName).toBe("Local Alpha");
    expect(JSON.stringify(rules)).not.toContain("Foreign Secret Name");

    const keeps = await listKeepApart(event.id);
    expect(keeps).toHaveLength(1);
    expect(keeps[0].guestAName).toBe("Removed guest");
    expect(keeps[0].guestBName).toBe("Local Alpha");
    expect(JSON.stringify(keeps)).not.toContain("Foreign Secret Name");
  });

  it("must-apart enforcement failure rolls back the rule (no displayed-but-unenforced rule)", async () => {
    const { event, a, b } = await setupPair("RulesEnforceRollback");
    const db = await getDb();
    await db.exec(
      `CREATE TRIGGER lane_a_fail_keep_insert BEFORE INSERT ON keep_apart
       WHEN NEW.event_id = '${event.id}'
       BEGIN SELECT RAISE(ABORT, 'injected enforcement failure'); END;`,
    );
    try {
      await expect(addSeatingRule(event.id, "must_apart", a.id, b.id)).rejects.toThrow(
        /injected enforcement failure/,
      );
    } finally {
      await db.exec(`DROP TRIGGER IF EXISTS lane_a_fail_keep_insert`);
    }
    expect(await listSeatingRules(event.id)).toHaveLength(0);
    expect(await keptApartFrom(event.id, a.id)).toEqual([]);
    // Not poisoned: the same add succeeds once enforcement can land.
    await addSeatingRule(event.id, "must_apart", a.id, b.id);
    expect(await listSeatingRules(event.id)).toHaveLength(1);
    expect(await keptApartFrom(event.id, a.id)).toEqual([b.id]);
  });

  it("a pre-existing keep-apart row already enforces must_apart (no duplicate, no failure)", async () => {
    const { event, a, b } = await setupPair("RulesPreexistingKeep");
    await addKeepApart(event.id, b.id, a.id);
    const rule = await addSeatingRule(event.id, "must_apart", a.id, b.id);
    expect(rule.kind).toBe("must_apart");
    expect(await listKeepApart(event.id)).toHaveLength(1);
    expect(await keptApartFrom(event.id, a.id)).toEqual([b.id]);
  });

  it("removing a must_apart rule is atomic with its paired keep-apart row", async () => {
    const { event, a, b } = await setupPair("RulesRemoveAtomic");
    const rule = await addSeatingRule(event.id, "must_apart", a.id, b.id);
    const db = await getDb();
    await db.exec(
      `CREATE TRIGGER lane_a_fail_keep_delete BEFORE DELETE ON keep_apart
       WHEN OLD.event_id = '${event.id}'
       BEGIN SELECT RAISE(ABORT, 'injected keep delete failure'); END;`,
    );
    try {
      await expect(removeSeatingRule(event.id, rule.id)).rejects.toThrow(
        /injected keep delete failure/,
      );
    } finally {
      await db.exec(`DROP TRIGGER IF EXISTS lane_a_fail_keep_delete`);
    }
    // Rollback: rule and enforcement both still present, never one alone.
    expect(await listSeatingRules(event.id)).toHaveLength(1);
    expect(await keptApartFrom(event.id, a.id)).toEqual([b.id]);
    expect(await removeSeatingRule(event.id, rule.id)).toBe(true);
    expect(await listSeatingRules(event.id)).toHaveLength(0);
    expect(await keptApartFrom(event.id, a.id)).toEqual([]);
  });
});
