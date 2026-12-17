/**
 * Postgres backup/restore drill (maturity slice B) — the PG
 * companion to the SQLite db:backup-drill. Same proof shape:
 * seed a source, dumpDatabase (REPEATABLE READ snapshot on PG),
 * restoreDatabase into a separate target, verify counts +
 * checksum + event presence, print timings + a DRILL_JSON line.
 *
 * Modes, labelled in every output line:
 * - REAL: PG_DRILL_SOURCE_URL + PG_DRILL_TARGET_URL, both
 *   loopback scratch-named databases (assertScratchPgUrl, no
 *   override), distinct from each other. The operator creates
 *   both databases empty; the target must hold no events
 *   (restore refuses otherwise, exactly like production
 *   recovery). Timings are that Postgres on that machine.
 * - PG-MEM (default): two in-process dialect-emulator databases.
 *   Proves the PG-dialect dump/restore path end to end; timings
 *   are NOT a Postgres RTO and must not be quoted as one.
 * DATABASE_URL set refuses the run: a live connection string in
 * the shell is never picked up by accident. Recovery procedure:
 * docs/recovery-runbook.md; drill history: docs/backup-drill.md.
 *
 *   npm run db:pg-backup-drill -- --guests=10000
 *   PG_DRILL_SOURCE_URL=postgres://u:p@localhost/seat_drill_src \
 *   PG_DRILL_TARGET_URL=postgres://u:p@localhost/seat_drill_dst \
 *     npm run db:pg-backup-drill -- --guests=10000
 */
import {
  __setDbForTests,
  closeDb,
  createPgAdapter,
  createPgPool,
  getDb,
  rows,
  type DbAdapter,
} from "../src/lib/db";
import { dumpDatabase, restoreDatabase } from "../src/lib/backup";
import { ensureDemoSeeded } from "../src/features/events";
import { assertScratchPgUrl } from "./scratch-pg-guard";
import { createPgMemScriptAdapter } from "./pgmem-adapter";

async function buildAdapters(): Promise<{
  source: DbAdapter;
  target: DbAdapter;
  mode: string;
}> {
  const sourceUrl = process.env.PG_DRILL_SOURCE_URL;
  const targetUrl = process.env.PG_DRILL_TARGET_URL;
  if (sourceUrl || targetUrl) {
    if (!sourceUrl || !targetUrl) {
      throw new Error(
        "Set both PG_DRILL_SOURCE_URL and PG_DRILL_TARGET_URL, or neither (pg-mem mode).",
      );
    }
    const src = assertScratchPgUrl(sourceUrl, "pg-drill source");
    const dst = assertScratchPgUrl(targetUrl, "pg-drill target");
    if (src.database === dst.database && src.host === dst.host) {
      throw new Error("Drill source and target must be different databases.");
    }
    return {
      source: createPgAdapter(createPgPool(sourceUrl, { ssl: false }) as never),
      target: createPgAdapter(createPgPool(targetUrl, { ssl: false }) as never),
      mode: `REAL Postgres (loopback "${src.database}" -> "${dst.database}")`,
    };
  }
  if (process.env.DATABASE_URL) {
    throw new Error(
      "Refusing: DATABASE_URL is set. Unset it, or set PG_DRILL_SOURCE_URL/PG_DRILL_TARGET_URL to loopback scratch databases.",
    );
  }
  return {
    source: await createPgMemScriptAdapter(),
    target: await createPgMemScriptAdapter(),
    mode: "PG-MEM dialect emulator (timings are NOT a Postgres RTO)",
  };
}

async function main(): Promise<void> {
  const guestsArg = process.argv.find((a) => a.startsWith("--guests="));
  const syntheticGuests = guestsArg ? Number(guestsArg.split("=")[1]) : 0;
  if (!Number.isInteger(syntheticGuests) || syntheticGuests < 0 || syntheticGuests > 200_000) {
    console.error("--guests must be an integer between 0 and 200000.");
    process.exit(1);
  }
  const { source, target, mode } = await buildAdapters();
  console.log(`PG backup drill — ${mode}; synthetic guests ${syntheticGuests}`);
  const t0 = Date.now();
  try {
    await __setDbForTests(source); // migrates the source
    await ensureDemoSeeded();
    if (syntheticGuests > 0) {
      const db0 = await getDb();
      const demo = rows<{ id: string }>(
        await db0.prepare("SELECT id FROM events LIMIT 1").all(),
      )[0];
      const now = new Date().toISOString();
      for (let start = 0; start < syntheticGuests; start += 200) {
        const n = Math.min(200, syntheticGuests - start);
        const tuples: string[] = [];
        const values: unknown[] = [];
        for (let k = 0; k < n; k++) {
          tuples.push("(?, ?, ?, ?)");
          values.push(`drill-guest-${start + k}`, demo.id, `Drill Guest ${start + k}`, now);
        }
        await db0
          .prepare(`INSERT INTO guests (id, event_id, name, created_at) VALUES ${tuples.join(", ")}`)
          .run(...values);
      }
    }
    const tSeed = Date.now();
    const file = await dumpDatabase();
    const totalRows = Object.values(file.counts).reduce((a, b) => a + b, 0);
    const backupBytes = Buffer.byteLength(JSON.stringify(file));
    const tBackup = Date.now();

    await __setDbForTests(target); // migrates the target
    const report = await restoreDatabase(file);
    const db = await getDb();
    const events = rows<{ n: number }>(
      await db.prepare("SELECT COUNT(*) AS n FROM events").all(),
    )[0]?.n ?? 0;
    const guestsInTarget = rows<{ n: number }>(
      await db.prepare("SELECT COUNT(*) AS n FROM guests").all(),
    )[0]?.n ?? 0;
    const tRestore = Date.now();

    console.log(
      `Drill backup: ${Object.keys(file.counts).length} tables, ${totalRows} rows, ` +
        `${backupBytes} bytes, checksum ${file.checksum.slice(0, 16)}…`,
    );
    console.log(
      `Restore verified: ${report.verified}, events in target: ${events}, ` +
        `guests in target: ${guestsInTarget}, mismatches: ${report.mismatches.length}`,
    );
    console.log(
      `Timings ms: seed+migrate ${tSeed - t0}, backup ${tBackup - tSeed}, ` +
        `restore+verify ${tRestore - tBackup}, total ${tRestore - t0}`,
    );
    console.log(
      `DRILL_JSON ${JSON.stringify({
        mode, syntheticGuests, tables: Object.keys(file.counts).length,
        rows: totalRows, backupBytes, seedMigrateMs: tSeed - t0,
        backupMs: tBackup - tSeed, restoreVerifyMs: tRestore - tBackup,
        totalMs: tRestore - t0, verified: report.verified,
      })}`,
    );
    if (!report.verified || events < 1) process.exit(1);
    console.log(`PG BACKUP DRILL: PASS (${mode})`);
  } finally {
    await closeDb().catch(() => undefined);
  }
}

if (process.argv[1]?.endsWith("pg-backup-drill.ts")) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
