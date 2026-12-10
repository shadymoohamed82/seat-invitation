/**
 * Migration 021 — ai_requests (T-mig-021, T0.8).
 *
 * - Fresh install: 021 applies, the column list equals the §6b
 *   allow-list exactly, nothing more.
 * - Second run is a no-op (idempotency + checksum).
 * - Postgres path (pg-mem): the same file applies and the table
 *   carries the same columns.
 */
import { describe, expect, it, afterEach } from "vitest";
import { useTempDb } from "./setup";
import {
  __setDbForTests,
  closeDb,
  getDb,
  row,
  rows,
} from "@/lib/db";
import { getTableColumns, migrateDatabase } from "@/lib/migrations";
import { createPgMemAdapter } from "./pgmem";

await useTempDb();

const ALLOW_LIST = [
  "id",
  "stage",
  "scope_kind",
  "scope_hash",
  "event_id",
  "action",
  "refusal_code",
  "model",
  "prompt_version",
  "input_chars",
  "output_chars",
  "sources_count",
  "latency_ms",
  "created_at",
];

afterEach(async () => {
  await closeDb();
  await __setDbForTests(null);
});

describe("migration 021 — ai_requests", () => {
  it("fresh install: column list equals the §6b allow-list, nothing more (T0.8)", async () => {
    const cols = await getTableColumns(await getDb(), "ai_requests");
    expect(cols).toEqual(ALLOW_LIST);
  });

  it("second migrateDatabase() run is a no-op (idempotent)", async () => {
    const before = row<{ n: number }>(
      await (await getDb()).prepare(`SELECT COUNT(*) AS n FROM schema_migrations WHERE version = '021'`).get(),
    )?.n;
    expect(before).toBe(1);
    await migrateDatabase();
    const after = row<{ n: number }>(
      await (await getDb()).prepare(`SELECT COUNT(*) AS n FROM schema_migrations WHERE version = '021'`).get(),
    )?.n;
    expect(after).toBe(1);
    expect(await getTableColumns(await getDb(), "ai_requests")).toEqual(ALLOW_LIST);
  });

  it("a telemetry row inserts and reads back with metadata only", async () => {
    const db = await getDb();
    await db
      .prepare(
        `INSERT INTO ai_requests (id, stage, scope_kind, scope_hash, event_id, action, refusal_code, model, prompt_version, input_chars, output_chars, sources_count, latency_ms, created_at)
         VALUES (?, 'write', 'event', 'abc', ?, 'draft', NULL, 'gemini-3.5-flash-lite', 'write-v1', 120, 90, 3, 42, '2027-01-01T00:00:00.000Z')`,
      )
      .run("probe-1", "event-1");
    const found = rows<Record<string, unknown>>(
      await db.prepare(`SELECT * FROM ai_requests WHERE id = ?`).all("probe-1"),
    );
    expect(found).toHaveLength(1);
    expect(Object.keys(found[0]).sort()).toEqual([...ALLOW_LIST].sort());
    expect(found[0].action).toBe("draft");
    await db.prepare(`DELETE FROM ai_requests WHERE id = ?`).run("probe-1");
  });

  it("Postgres path (pg-mem): the same file applies with the same columns", async () => {
    const db = await createPgMemAdapter();
    await __setDbForTests(db);
    const recorded = row<{ n: number }>(
      await db.prepare(`SELECT COUNT(*) AS n FROM schema_migrations WHERE version = '021'`).get(),
    );
    expect(recorded?.n).toBe(1);
    const cols = rows<{ column_name: string }>(
      await db
        .prepare(
          `SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'ai_requests' ORDER BY ordinal_position`,
        )
        .all(),
    ).map((r) => r.column_name);
    expect(cols).toEqual(ALLOW_LIST);
    await closeDb();
  });
});
