/**
 * Vitest setup file: runs once per test-file worker, BEFORE the test
 * file's module code. Registered in vitest.config.ts (setupFiles).
 *
 * Its job is a safe fallback, not the migration mechanism itself:
 * - Tests must never touch a real database, so any DATABASE_URL the
 *   environment carries is dropped and DATABASE_PATH points at a
 *   fresh temp SQLite file (never the dev database).
 * - That fallback database is migrated, so a test file that touches
 *   the database WITHOUT calling useTempDb() still gets a migrated
 *   schema instead of getDb()'s fail-fast error.
 *
 * Test files that DO call useTempDb() (tests/setup.ts) close this
 * fallback connection, point DATABASE_PATH at their own temp file,
 * and migrate that one instead — each file keeps its own database.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
// Zod 4 migration: activate the v3 default-error-wording pin
// (src/lib/zod.ts) in every test worker, so tests that parse schemas
// directly — without importing a src module first — still see the
// pinned messages. Production gets the same pin through the
// `@/lib/zod` import chain; this is the test-side guarantee of it.
import "../src/lib/zod";
import { migrateDatabase } from "../src/lib/migrations";

delete process.env.DATABASE_URL;
const file = path.join(
  fs.mkdtempSync(path.join(os.tmpdir(), "seat-test-setup-")),
  "test.db",
);
process.env.DATABASE_PATH = file;
await migrateDatabase();
