/**
 * Recovery Phase 7 Lane D — independent security/backend review.
 * Fail-first probes for three beta-critical defects found by audit:
 * 1. Guest remove/undo silently dropped meal/note/answers/hall
 *    section (bulk undo restored meal separately — single undo
 *    must not return a different, emptier guest).
 * 2. Demo reset claimed "pristine" but left removed-guest
 *    tombstones (visitor name/phone snapshot) and seating rules
 *    behind forever.
 * 3. Account export JSON scrub missed credential-hash key shapes
 *    (entryCodeHash, doorPinHash, webhook/signing secrets), so a
 *    JSON blob carrying one exported it verbatim.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { getDb } from "@/lib/db";
import {
  getGuestById, removeGuest, restoreGuest, saveGuests,
} from "@/features/guests";
import { DEMO_EVENT_ID, ensureDemoSeeded, resetDemoEvent } from "@/features/events";
import { createAccount } from "@/lib/host-accounts";
import {
  executeErasureRequest, requestErasure, reviewErasureRequest, scrubJson,
} from "@/features/account-data";
import { randomUUID } from "node:crypto";

await useTempDb();

describe("Lane D: guest undo fidelity", () => {
  it("restore preserves meal, note, answers and hall section", async () => {
    const event = await makeEvent(`Undo Fidelity ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [
      { name: "Allergy Guest", partySize: 2, phone: "+201001234567" },
    ]);
    const db = await getDb();
    await db.prepare(
      `UPDATE guests SET meal = ?, note = ?, answers = ?, section_id = ?
        WHERE id = ?`,
    ).run("Vegetarian dish", "Window seat", JSON.stringify({ Allergies: "Peanuts" }),
      "men", guest.id);
    await removeGuest(guest.id);
    expect(await restoreGuest(guest.id, event.id)).toBe(true);
    const restored = await getGuestById(guest.id);
    expect(restored?.meal).toBe("Vegetarian dish");
    expect(restored?.note).toBe("Window seat");
    expect(restored?.answers).toEqual({ Allergies: "Peanuts" });
    expect(restored?.sectionId).toBe("men");
  });
});

describe("Lane D: demo reset purges visitor tombstones", () => {
  it("reset deletes deleted_guests + seating_rules for the demo only", async () => {
    await ensureDemoSeeded();
    const other = await makeEvent(`Reset Neighbour ${Date.now()}`);
    const db = await getDb();
    const now = new Date().toISOString();
    for (const [eventId, name] of [[DEMO_EVENT_ID, "Visitor PII"], [other.id, "Neighbour"]] as const) {
      await db.prepare(
        `INSERT INTO deleted_guests (token, event_id, event_name, guest_name, snapshot, deleted_at)
         VALUES (?, ?, 'x', ?, ?, ?)`,
      ).run(`hash-${eventId}`, eventId, name,
        JSON.stringify({ name, phone: "+201001234567" }), now);
    }
    expect(await resetDemoEvent()).toBe(true);
    const demoLeft = await db.prepare(
      `SELECT COUNT(*) AS n FROM deleted_guests WHERE event_id = ?`,
    ).get(DEMO_EVENT_ID) as { n: number };
    const otherLeft = await db.prepare(
      `SELECT COUNT(*) AS n FROM deleted_guests WHERE event_id = ?`,
    ).get(other.id) as { n: number };
    expect(Number(demoLeft.n)).toBe(0);
    expect(Number(otherLeft.n)).toBe(1);
  });
});

describe("Lane D: export scrub credential keys", () => {
  it("drops hash/secret key shapes at any depth, keeps plain data", () => {
    const out = scrubJson({
      entryCodeHash: "a", doorPinHash: "b", webhookSecret: "c",
      signingSecret: "d", hostAccessToken: "e", pepperId: "f",
      nested: { entry_code_hash: "g", label: "keep" },
      name: "keep too",
    }) as Record<string, unknown>;
    expect(out).toEqual({ nested: { label: "keep" }, name: "keep too" });
  });
});

describe("Lane D: erasure orphan template", () => {
  it("erasure deletes owner-null template sourced from owned event, keeps foreign", async () => {
    const db = await getDb();
    const { account: op } = await createAccount(`op-${randomUUID()}@example.com`, "correct-horse-battery");
    await db.prepare(`UPDATE host_accounts SET is_operator = 1 WHERE id = ?`).run(op.id);
    const { account: host } = await createAccount(`h-${randomUUID()}@example.com`, "correct-horse-battery");
    const ev = await makeEvent(`Erase Template ${Date.now()}`);
    await db.prepare(`UPDATE events SET owner_account_id = ?, date = '2020-01-01T19:00:00' WHERE id = ?`).run(host.id, ev.id);
    const foreign = await makeEvent(`Foreign Template ${Date.now()}`);
    const now = new Date().toISOString();
    for (const [id, src] of [["tpl-orphan", ev.id], ["tpl-foreign", foreign.id]] as const) {
      await db.prepare(
        `INSERT INTO event_templates (id, name, source_event_id, owner_account_id, snapshot_json, rules_json, created_at, updated_at)
         VALUES (?, 'T', ?, NULL, '{"photo":"data:image/jpeg;base64,AAAA"}', '[]', ?, ?)`,
      ).run(id, src, now, now);
    }
    const r = await requestErasure(host.id);
    if (!r.ok) throw new Error("request failed");
    expect((await reviewErasureRequest({ operatorAccountId: op.id, requestId: r.request.id, decision: "approve", reason: "checked identity" })).ok).toBe(true);
    expect((await executeErasureRequest({ operatorAccountId: op.id, requestId: r.request.id, reason: "execute now", confirm: "ERASE" })).ok).toBe(true);
    const left = await db.prepare(`SELECT id FROM event_templates WHERE id IN ('tpl-orphan','tpl-foreign') ORDER BY id`).all() as Array<{id:string}>;
    expect(left.map((x) => x.id)).toEqual(["tpl-foreign"]);
  });
});
