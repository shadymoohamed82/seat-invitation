/**
 * Check10 slice B — god-file extractions, behaviour preserved.
 *
 * templates.ts → builtin-templates.ts, db.ts → db-pg-adapter.ts,
 * guests.ts → guest-removal.ts (verbatim moves + re-exports).
 * These tests drive the ORIGINAL public surfaces only
 * (@/features/templates, @/features/guests, @/lib/db), so a
 * broken re-export or a behaviour drift in the moved code fails
 * here even though no caller changed.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { createPgAdapter, lockOperationId, type PgPoolLike } from "@/lib/db";
import {
  BUILTIN_TEMPLATE_KEYS,
  builtinTemplateId,
  builtinTemplateKey,
  getBuiltinTemplate,
  isBuiltinTemplateId,
  listBuiltinTemplates,
  templateSummary,
} from "@/features/templates";
import {
  getDeletedGuestByToken,
  getGuestById,
  removeGuest,
  restoreGuest,
  saveGuests,
} from "@/features/guests";

await useTempDb();

describe("builtin templates (extracted to builtin-templates.ts)", () => {
  it("keys, ids and lookup round-trip in display order", () => {
    expect(BUILTIN_TEMPLATE_KEYS).toEqual([
      "annual-dinner",
      "wedding",
      "engagement",
      "katb-kitab",
      "henna",
      "birthday",
      "graduation",
      "baby-shower",
      "standing-reception",
      "conference",
    ]);
    for (const key of BUILTIN_TEMPLATE_KEYS) {
      const id = builtinTemplateId(key);
      expect(isBuiltinTemplateId(id)).toBe(true);
      expect(builtinTemplateKey(id)).toBe(key);
      expect(getBuiltinTemplate(id)?.id).toBe(id);
    }
    expect(isBuiltinTemplateId("builtin-nope")).toBe(false);
    expect(builtinTemplateKey("some-host-template")).toBeNull();
    expect(getBuiltinTemplate("some-host-template")).toBeUndefined();
  });

  it("snapshots keep their persona-true shapes", () => {
    const dinner = getBuiltinTemplate("builtin-annual-dinner")!;
    expect(dinner.snapshot.hall?.venueId).toBe("grand-hall");
    expect(dinner.snapshot.linkMode).toBe("private");
    expect(dinner.snapshot.doorMode).toBe("qr");
    const wedding = getBuiltinTemplate("builtin-wedding")!;
    expect(wedding.snapshot.hall).toBeNull();
    expect(wedding.snapshot.linkMode).toBe("general");
    expect(wedding.snapshot.generalOpen).toBe(true);
    expect(wedding.snapshot.doorMode).toBe("name-list");
    const summary = templateSummary(dinner);
    expect(summary.builtinKey).toBe("annual-dinner");
    expect(summary.seats).toBeGreaterThan(0);
    expect(templateSummary(wedding).seats).toBe(0);
  });

  it("listBuiltinTemplates returns a copy, constants unmutated", () => {
    const list = listBuiltinTemplates();
    expect(list.map((t) => t.id)).toEqual(
      BUILTIN_TEMPLATE_KEYS.map(builtinTemplateId),
    );
    list.pop();
    expect(listBuiltinTemplates()).toHaveLength(BUILTIN_TEMPLATE_KEYS.length);
  });
});

describe("pg adapter (extracted to db-pg-adapter.ts)", () => {
  function fakePool() {
    const calls: Array<{ sql: string; params?: unknown[] }> = [];
    const pool: PgPoolLike = {
      query: async (sql, params) => {
        calls.push({ sql, params });
        return { rows: [{ id: "r1" }], rowCount: 1 };
      },
      connect: async () => {
        throw new Error("not used");
      },
      end: async () => undefined,
    };
    return { pool, calls };
  }

  it("translates placeholders and binds params as before", async () => {
    const { pool, calls } = fakePool();
    const db = createPgAdapter(pool);
    expect(db.kind).toBe("pg");
    const run = await db
      .prepare("UPDATE guests SET name = ? WHERE id = ?")
      .run("Nour", "g1");
    expect(run.changes).toBe(1);
    expect(calls[0]).toEqual({
      sql: "UPDATE guests SET name = $1 WHERE id = $2",
      params: ["Nour", "g1"],
    });
    expect(await db.prepare("SELECT id FROM guests WHERE id = ?").get("g1"))
      .toEqual({ id: "r1" });
    await expect(db.exec("PRAGMA journal_mode = WAL")).rejects.toThrow(
      "PRAGMA is SQLite-only",
    );
  });

  it("lockOperationId is a no-op off pg and locks on pg", async () => {
    const { pool, calls } = fakePool();
    const pg = createPgAdapter(pool);
    await lockOperationId(pg, "op-123");
    expect(calls).toHaveLength(1);
    expect(calls[0].sql).toContain("pg_advisory_xact_lock(727272, $1::integer)");
    expect(typeof calls[0].params?.[0]).toBe("number");
    // Same operation id → same hash (serialisation key is stable).
    await lockOperationId(pg, "op-123");
    expect(calls[1].params?.[0]).toBe(calls[0].params?.[0]);
    const sqliteLike = { ...pg, kind: "sqlite" as const };
    await lockOperationId(sqliteLike, "op-123");
    expect(calls).toHaveLength(2);
  });
});

describe("guest removal (extracted to guest-removal.ts)", () => {
  it("remove → tombstone → restore round-trips through the public surface", async () => {
    const event = await makeEvent("Check10 B Dinner");
    const [guest] = await saveGuests(event.id, [
      { name: "Mona Adel", partySize: 2 },
    ]);
    await removeGuest(guest.id);
    expect(await getGuestById(guest.id)).toBeUndefined();
    const tombstone = await getDeletedGuestByToken(guest.token!);
    expect(tombstone?.eventId).toBe(event.id);
    expect(tombstone?.guestName).toBe("Mona Adel");
    // Cross-event restore is refused; same-event restore works.
    expect(await restoreGuest(guest.id, "another-event")).toBe(false);
    expect(await restoreGuest(guest.id, event.id)).toBe(true);
    const restored = await getGuestById(guest.id);
    expect(restored?.token).toBe(guest.token);
    expect(restored?.entryCode).toBe(guest.entryCode);
    expect(restored?.status).toBe("INVITED");
    expect(await getDeletedGuestByToken(guest.token!)).toBeUndefined();
    // Nothing left to restore a second time.
    expect(await restoreGuest(guest.id, event.id)).toBe(false);
  });
});
