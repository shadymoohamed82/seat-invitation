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

// Activate slice A: account authority + team workspaces are
// DEFAULT-ON in production (unset env = on). The suite baseline
// pins the explicit rollback instead, so the hundreds of
// creation-mechanics / legacy-matrix tests keep testing the one
// variable they name. This does NOT hide the shipped default:
// tests/activate-account-team-default.test.ts deletes both vars
// and proves the default-on journey end to end, and the journey
// files that delete every flag run default-on too. A test that
// wants the shipped product must delete these vars itself.
process.env.ORGANIZER_ACCOUNT_AUTHORITY = "off";
process.env.TEAM_WORKSPACES = "off";

delete process.env.DATABASE_URL;
const setupDir = fs.mkdtempSync(path.join(os.tmpdir(), "seat-test-setup-"));
const file = path.join(setupDir, "test.db");
// Slice H: temp test databases were never deleted — a full suite
// leaks one migrated DB per test file (314 files), which filled a
// 512 MB /tmp and failed every suite with ENOSPC. Remove on exit.
process.on("exit", () => {
  try { fs.rmSync(setupDir, { recursive: true, force: true }); } catch { /* best effort */ }
});
process.env.DATABASE_PATH = file;
await migrateDatabase();
