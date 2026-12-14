/**
 * npx tsx scripts/access-backfill-rollback.ts — grandfather
 * backfill DATA rollback (close-round slice 3; plan + order in
 * docs/flag-on-readiness.md).
 *
 * Primary rollback is always the flag (ACCESS_LOCK_MODE=off).
 * This tool is only for undoing the backfill rows themselves
 * before any enforcing stage. DRY-RUN BY DEFAULT; execution
 * demands --execute --confirm-remove-grandfather-passes and the
 * module refuses while an enforcing stage is on. Removes only
 * grandfathered/demo backfill passes; paid passes are untouched.
 * Reads DATABASE_URL or DATABASE_PATH exactly like the server —
 * point it at scratch first, always.
 */
import { closeDb } from "../src/lib/db";
import { rollbackGrandfatherBackfill } from "../src/features/access";

async function main(): Promise<number> {
  try {
    const execute = process.argv.includes("--execute");
    if (execute && !process.argv.includes("--confirm-remove-grandfather-passes")) {
      console.error(
        "access-backfill-rollback REFUSED: --execute needs " +
          "--confirm-remove-grandfather-passes. Run without --execute for the dry-run plan first.",
      );
      return 2;
    }
    const result = await rollbackGrandfatherBackfill({ dryRun: !execute });
    if (!result.ok) {
      console.error(`access-backfill-rollback REFUSED ${result.code}: ${result.message}`);
      return 1;
    }
    console.log(
      execute
        ? `Rollback executed: planned=${result.planned} removed=${result.removed} ` +
            `unstampedPublished=${result.unstampedPublished}. Re-running removes 0 (idempotent).`
        : `Dry-run plan (nothing written): planned=${result.planned} ` +
            `wouldUnstampPublished=${result.unstampedPublished}`,
    );
    return 0;
  } catch (err) {
    console.error(
      `access-backfill-rollback FAILED: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 1;
  } finally {
    await closeDb();
  }
}

main().then((code) => process.exit(code));
