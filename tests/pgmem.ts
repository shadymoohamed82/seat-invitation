/**
 * Test-only pg-mem adapter (backend wave Phase 2).
 *
 * Builds a pg adapter over pg-mem's pg-compatible Pool — the same
 * `pg` Pool interface production uses, with no worker thread and no
 * `Atomics.wait` in between. pg-mem ignores BEGIN/COMMIT/ROLLBACK,
 * so the adapter is built with txHooks (backup on begin, restore on
 * rollback) that emulate a real rollback — the same emulation the
 * old bridge worker did, moved to the adapter where it belongs.
 *
 * Usage (pg-path test files):
 *   beforeAll(async () => {
 *     await __setDbForTests(await createPgMemAdapter());
 *   });
 *   afterAll(async () => { await closeDb(); });
 */
import { createRequire } from "node:module";
import { createPgAdapter, type DbAdapter } from "@/lib/db";

const require = createRequire(import.meta.url);

export async function createPgMemAdapter(): Promise<DbAdapter> {
  const { newDb } = require("pg-mem") as typeof import("pg-mem");
  const memDb = newDb();
  const pgMem = memDb.adapters.createPg();
  const pool = new pgMem.Pool();
  return createPgAdapter(pool as never, {
    txHooks: {
      backup: () => memDb.backup(),
      restore: (snapshot: unknown) => {
        (snapshot as { restore: () => void }).restore();
      },
    },
  });
}
