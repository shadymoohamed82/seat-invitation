/**
 * pg-mem adapter for the maturity-B measurement/drill scripts
 * when no real scratch Postgres is available. Same construction
 * as tests/pgmem.ts (kept separate: scripts must not import the
 * test tree). pg-mem is a Postgres-DIALECT emulator in-process:
 * it proves SQL shape, statement counts and restore logic, and
 * its timings are NOT Postgres timings — every script using this
 * labels its output accordingly and never quotes pg-mem p95/RTO
 * as a Postgres number.
 */
import { createRequire } from "node:module";
import { createPgAdapter, type DbAdapter } from "../src/lib/db";

const require = createRequire(import.meta.url);

export async function createPgMemScriptAdapter(
  poolMax?: number,
): Promise<DbAdapter> {
  const { newDb } = require("pg-mem") as typeof import("pg-mem");
  const memDb = newDb();
  const pgMem = memDb.adapters.createPg();
  const pool = new pgMem.Pool(poolMax ? { max: poolMax } : undefined);
  return createPgAdapter(pool as never, {
    txHooks: {
      backup: () => memDb.backup(),
      restore: (snapshot: unknown) => {
        (snapshot as { restore: () => void }).restore();
      },
    },
  });
}
