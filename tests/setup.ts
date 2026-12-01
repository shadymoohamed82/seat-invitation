/**
 * Shared test setup: every test file points DATABASE_PATH at its own
 * temp file before any service touches the database. getDb() reads the
 * variable lazily on first use, so setting it at module top is safe.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ensureVenues } from "@/lib/venues";
import { createEvent } from "@/lib/events";
import type { Event } from "@/lib/types";

export function useTempDb(): string {
  const file = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), "seat-test-")),
    "test.db",
  );
  process.env.DATABASE_PATH = file;
  return file;
}

export function makeEvent(name = "Test Dinner"): Event {
  ensureVenues();
  return createEvent({
    name,
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
  });
}
