/**
 * npm run access:backfill — grandfather backfill + reconciliation
 * + staged-flip readiness (access-control slice 5).
 *
 * Reads DATABASE_URL (Postgres / Neon) or DATABASE_PATH (local
 * SQLite file), exactly like the server. DRY-RUN BY DEFAULT:
 * prints the plan and the reconciliation counts and writes
 * nothing. Execution demands the explicit confirm flag naming
 * what it does, and the module itself refuses to execute while
 * any enforcing stage is on (rollback first) or with a cutoff
 * later than the first recorded backfill.
 *
 * Usage:
 *   npm run access:backfill
 *       Dry-run plan + reconciliation (cutoff = recorded, else now).
 *   npm run access:backfill -- --cutoff=2026-12-13T00:00:00Z
 *       Dry-run against an explicit cutoff.
 *   npm run access:backfill -- --execute --confirm-grandfather-all --cutoff=<ISO>
 *       Execute the backfill in one transaction, then print the
 *       post-run reconciliation. Record the cutoff it prints;
 *       re-runs reuse it (idempotent).
 *   npm run access:backfill -- --check-flip=enforce-publish
 *       Reconciliation + readiness verdict for the next stage.
 *       Exit 1 when NOT READY. --passkey-verified is the
 *       coordinator's attestation that operator passkey step-up
 *       verifies for real (Better Auth round) — never pass it
 *       before that is true; without it every enforcing target
 *       is NOT READY by design.
 *
 * This tool never flips ACCESS_LOCK_MODE. The flip is an
 * environment change the coordinator makes stage by stage
 * (off → shadow → enforce-publish → enforce), reading this
 * tool's verdict before each step. Rollback = flag off.
 */
import { closeDb } from "../src/lib/db";
import {
  accessLockMode,
  evaluateFlipReadiness,
  executeGrandfatherBackfill,
  formatReconciliationReport,
  operatorPasskeyReadiness,
  reconcileAccessState,
  type AccessLockMode,
} from "../src/features/access";

const STAGES: AccessLockMode[] = ["off", "shadow", "enforce-publish", "enforce"];

function arg(name: string): string | undefined {
  const prefix = `--${name}=`;
  const found = process.argv.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length) : undefined;
}
function flag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

async function main(): Promise<number> {
  let code = 0;
  try {
    // One effective cutoff for plan, execution and reconciliation:
    // the explicit arg, else the recorded first-backfill cutoff,
    // else now (reconcileAccessState resolves that order).
    const cutoff = arg("cutoff") ?? (await reconcileAccessState({})).cutoff;
    const checkFlip = arg("check-flip");
    if (checkFlip !== undefined && !STAGES.includes(checkFlip as AccessLockMode)) {
      console.error(
        `access:backfill FAILED: --check-flip must be one of ${STAGES.join(", ")}`,
      );
      return 2;
    }

    if (flag("execute")) {
      if (!flag("confirm-grandfather-all")) {
        console.error(
          "access:backfill REFUSED: --execute needs --confirm-grandfather-all " +
            "(every existing event at the cutoff gets a grandfathered pass). " +
            "Run without --execute for the dry-run plan first.",
        );
        return 2;
      }
      const result = await executeGrandfatherBackfill({
        cutoff,
        allowLaterCutoff: flag("allow-later-cutoff"),
      });
      if (!result.ok) {
        console.error(`access:backfill REFUSED ${result.code}: ${result.message}`);
        return 1;
      }
      console.log(
        `Backfill executed: cutoff=${result.cutoff} planned=${result.planned} ` +
          `inserted=${result.inserted} stampedPublished=${result.stampedPublished} ` +
          `skippedAttached=${result.skippedAttached} ` +
          `excludedAfterCutoff=${result.excludedAfterCutoff} ` +
          `(demo=${result.demoPlanned} active=${result.activePlanned} ` +
          `consumed=${result.consumedPlanned})`,
      );
      console.log("Record that cutoff; re-runs reuse it and insert nothing twice.");
    } else {
      const plan = await executeGrandfatherBackfill({ dryRun: true, cutoff });
      if (!plan.ok) {
        console.error(`access:backfill FAILED ${plan.code}: ${plan.message}`);
        return 1;
      }
      if (plan.wouldRefuse) {
        console.log(
          `EXECUTION WOULD REFUSE ${plan.wouldRefuse.code}: ${plan.wouldRefuse.message}`,
        );
      }
      console.log(
        `Dry-run plan (nothing written): cutoff=${plan.cutoff} planned=${plan.planned} ` +
          `skippedAttached=${plan.skippedAttached} ` +
          `excludedAfterCutoff=${plan.excludedAfterCutoff} ` +
          `(demo=${plan.demoPlanned} active=${plan.activePlanned} ` +
          `consumed=${plan.consumedPlanned})`,
      );
    }

    const reconciliation = await reconcileAccessState({ cutoff });
    // Passkey gate is DB-counted (≥2 on one operator account) AND
    // ceremony-attested: the flag alone can no longer claim ready.
    const passkeys = await operatorPasskeyReadiness();
    console.log(
      `operator passkeys: ${passkeys.maxPasskeysPerOperator}/${passkeys.minimum} ` +
        `on the best operator account (${passkeys.operatorAccounts} operator account(s), ` +
        `${passkeys.enrolledPasskeys} enrolled) — ${passkeys.ready ? "enrolment ready" : "NOT ready"}`,
    );
    for (const warning of passkeys.warnings) console.log(`  warning ${warning}`);
    const readiness = checkFlip
      ? evaluateFlipReadiness({
          currentMode: accessLockMode(),
          target: checkFlip as AccessLockMode,
          passkeyVerified: flag("passkey-verified") && passkeys.ready,
          reconciliation,
        })
      : undefined;
    console.log(formatReconciliationReport(reconciliation, readiness));
    if (readiness && !readiness.ready) code = 1;
  } catch (err) {
    console.error(
      `access:backfill FAILED: ${err instanceof Error ? err.message : String(err)}`,
    );
    code = 1;
  } finally {
    await closeDb();
  }
  return code;
}

main().then((code) => process.exit(code));
