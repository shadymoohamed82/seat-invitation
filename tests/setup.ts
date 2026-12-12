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
  const file = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), "seat-test-")),
    "test.db",
  );
  process.env.DATABASE_PATH = file;
  // getDb() no longer creates schema (migrations round, 2026-12-03):
  // run the pending migrations now, so every service call below
  // sees a migrated database. This is the shared migration wiring —
  // no test file migrates on its own.
  await migrateDatabase();
  return file;
}

export async function makeEvent(name = "Test Dinner"): Promise<Event> {
  await ensureVenues();
  return await createEvent({
    name,
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
  });
}
