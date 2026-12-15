/**
 * Shared test setup: every test file points DATABASE_PATH at its own
 * temp file before any service touches the database. getDb() reads the
 * variable lazily on first use, so setting it at module top is safe.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeDb } from "@/lib/db";
import { migrateDatabase } from "@/lib/migrations";
import { ensureVenues } from "@/features/seating";
import { createEvent } from "@/features/events";
import crypto from "node:crypto";
import { getDb } from "@/lib/db";
import { newToken } from "@/lib/tokens";
import type { Event } from "@/lib/types";

export async function useTempDb(): Promise<string> {
  // The vitest setup file may have opened a fallback database in
  // this worker; close it so the DATABASE_PATH below is honoured.
  // (getDb() caches its adapter on first open — without this, the
  // new path would be ignored and test files would share one DB.)
  await closeDb();
  // A temp database is always SQLite, even if the environment
  // carries a DATABASE_URL (openDb prefers DATABASE_URL over the path).
  delete process.env.DATABASE_URL;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "seat-test-"));
  const file = path.join(dir, "test.db");
  // Slice H: delete the temp DB when the worker exits (see
  // vitest.setup.ts — leaked DBs filled /tmp and broke the suite).
  process.on("exit", () => {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* best effort */ }
  });
  process.env.DATABASE_PATH = file;
  // getDb() no longer creates schema (migrations round, 2026-12-03):
  // run the pending migrations now, so every service call below
  // sees a migrated database. This is the shared migration wiring —
  // no test file migrates on its own.
  await migrateDatabase();
  return file;
}

/**
 * Door credentials issued for makeEvent events (security A: door
 * APIs require one). Tests that call door routes inject the header
 * via doorCredHeaders(eventId); tests for the refusal itself simply
 * omit it.
 */
export const doorCredentials = new Map<string, string>();
export function doorCredHeaders(eventId: string | undefined | null): Record<string, string> {
  const cred = eventId ? doorCredentials.get(eventId) : undefined;
  return cred ? { "x-door-credential": cred } : {};
}
/** Inject per-entry doorCredential into a sync body, in place. */
export function withDoorCreds<T extends { events?: Record<string, unknown>[] }>(body: T): T {
  for (const e of body.events ?? []) {
    const cred = typeof e.eventId === "string" ? doorCredentials.get(e.eventId) : undefined;
    if (cred && !e.doorCredential) e.doorCredential = cred;
  }
  return body;
}

export async function makeEvent(name = "Test Dinner"): Promise<Event> {
  await ensureVenues();
  const event = await createEvent({
    name,
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
  });
  // Fixture only: hash written directly (no audit row — audit tests
  // count entries), tolerant of partially-migrated databases in
  // migration tests where the column does not exist yet.
  try {
    const cred = newToken();
    await (await getDb())
      .prepare(`UPDATE events SET door_credential_hash = ? WHERE id = ?`)
      .run(crypto.createHash("sha256").update(cred, "utf8").digest("hex"), event.id);
    doorCredentials.set(event.id, cred);
  } catch { /* pre-036 database: no door credential column */ }
  return event;
}
