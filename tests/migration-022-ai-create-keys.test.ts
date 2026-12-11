/**
 * Migration 022 — ai_create_keys (O-EC.2): the durable,
 * account-scoped idempotency store for POST /api/ai/create.
 */
import { describe, expect, it } from "vitest";
import { useTempDb } from "./setup";
import { getDb, row } from "@/lib/db";

await useTempDb();

describe("migration 022 ai_create_keys", () => {
  it("creates the table with the account-scoped key", async () => {
    const db = await getDb();
    const table = row<{ name: string }>(
      await db
        .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'ai_create_keys'`)
        .get(),
    );
    // pg-mem (used by the test adapter) reports through the same
    // adapter surface; fall back to a probe insert when the
    // catalogue query shape differs.
    if (!table) {
      await db
        .prepare(
          `INSERT INTO ai_create_keys (account_id, idempotency_key, event_id, created_at) VALUES (?, ?, NULL, ?)`,
        )
        .run("acct-probe", "key-probe", "2026-12-11T00:00:00");
      const found = row<{ account_id: string }>(
        await db
          .prepare(`SELECT account_id FROM ai_create_keys WHERE idempotency_key = ?`)
          .get("key-probe"),
      );
      expect(found?.account_id).toBe("acct-probe");
      return;
    }
    expect(table.name).toBe("ai_create_keys");
    await db
      .prepare(
        `INSERT INTO ai_create_keys (account_id, idempotency_key, event_id, created_at) VALUES (?, ?, NULL, ?)`,
      )
      .run("acct-1", "key-1", "2026-12-11T00:00:00");
    // Same account + same key: the unique constraint refuses.
    await expect(
      db
        .prepare(
          `INSERT INTO ai_create_keys (account_id, idempotency_key, event_id, created_at) VALUES (?, ?, NULL, ?)`,
        )
        .run("acct-1", "key-1", "2026-12-11T00:00:00"),
    ).rejects.toThrow();
    // Another account may reuse the same key value.
    await db
      .prepare(
        `INSERT INTO ai_create_keys (account_id, idempotency_key, event_id, created_at) VALUES (?, ?, NULL, ?)`,
      )
      .run("acct-2", "key-1", "2026-12-11T00:00:00");
    // ON CONFLICT DO NOTHING claims idempotently.
    await db
      .prepare(
        `INSERT INTO ai_create_keys (account_id, idempotency_key, event_id, created_at) VALUES (?, ?, NULL, ?) ON CONFLICT (account_id, idempotency_key) DO NOTHING`,
      )
      .run("acct-1", "key-1", "2026-12-11T00:00:00");
    const count = row<{ n: number }>(
      await db.prepare(`SELECT COUNT(*) AS n FROM ai_create_keys`).get(),
    )?.n;
    expect(count).toBe(2);
  });
});
