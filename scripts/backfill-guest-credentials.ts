/**
 * Operator backfill + readiness check for migration 052 (guest
 * credential derivation, phase 1): fill token_hash /
 * entry_code_hash for legacy plaintext guest rows so lookups go
 * hash-first. Idempotent; never clears plaintext (that is the
 * phase-2 contract — see docs/adr-guest-credential-derivation.md).
 *
 * Run with the production pepper in the environment:
 *   GUEST_TOKEN_PEPPER=… npx tsx scripts/backfill-guest-credentials.ts
 * (DATABASE_URL / DATABASE_PATH select the database, as the server.)
 * Entry-code hashes are skipped and counted when no pepper is
 * configured — an unpeppered hash of a ~30-bit code would be
 * brute-forceable, so it is never written.
 *
 *   … scripts/backfill-guest-credentials.ts --check
 *
 * is the read-only phase-2 gate: counts only (no token, code,
 * hash or pepper value), exit 0 only when the backfill/soak
 * evidence is complete. It never declares the HIGH closed —
 * legacy plaintext, tombstone plaintext and old backups remain
 * until the contract + backup rotation (ADR runbook).
 */
import { closeDb } from "../src/lib/db";
import { backfillGuestCredentialHashes } from "../src/lib/guest-credentials";
import { guestCredentialReadiness } from "../src/lib/guest-credential-readiness";

async function printReadiness(): Promise<boolean> {
  const r = await guestCredentialReadiness();
  console.log(
    `Readiness (counts only): schema052=${r.schema052} ` +
      `peppers=${r.peppersConfigured.join(",") || "none"} ` +
      `current=${r.currentPepperId ?? "none"} ` +
      `devPepper=${r.usingDevPepper} ` +
      `unusablePepperEnv=${r.unusablePepperEnv.join(",") || "none"} ` +
      `pepperV1Conflict=${r.pepperV1Conflict}`,
  );
  console.log(
    `Guests: total=${r.guestsTotal} ` +
      `legacyPlaintext=${r.legacyPlaintextGuests} ` +
      `missingTokenHashes=${r.missingTokenHashes} ` +
      `missingEntryCodeHashes=${r.missingEntryCodeHashes} ` +
      `derivedPepperMissing=${r.derivedGuestsPepperMissing} ` +
      `derivedNoPepperId=${r.derivedGuestsNoPepperId}`,
  );
  console.log(
    `Tombstones: plaintextKeys=${r.tombstonePlaintextKeys} ` +
      `snapshotPlaintext=${r.tombstoneSnapshotPlaintext}`,
  );
  console.log(
    r.phase2GateReady
      ? "Phase-2 gate: READY for the contract decision (HIGH still " +
        "open until contract + backup rotation land)."
      : `Phase-2 gate: NOT ready — blockers: ${r.blockers.join(", ")}`,
  );
  return r.phase2GateReady;
}

async function main(): Promise<void> {
  if (process.argv.includes("--check")) {
    const ready = await printReadiness();
    await closeDb();
    if (!ready) process.exit(1);
    return;
  }
  const report = await backfillGuestCredentialHashes();
  console.log(
    `Backfilled ${report.tokenHashes} token hash(es), ` +
      `${report.entryCodeHashes} entry-code hash(es); ` +
      `${report.entryCodesSkippedNoPepper} entry code(s) skipped ` +
      `(no pepper configured), ${report.entryCodeCollisions} ` +
      `entry-code collision(s) and ${report.tokenCollisions} ` +
      `token collision(s) left unwritten. ` +
      `Plaintext columns untouched (phase 2).`,
  );
  await printReadiness();
  await closeDb();
  // Loud, not silent (F1/F2): a backfill that skipped for want of a
  // configured pepper, or left collisions, has NOT satisfied the
  // phase-2 gate — the operator must see a failing exit.
  if (report.entryCodesSkippedNoPepper > 0
    || report.entryCodeCollisions > 0
    || report.tokenCollisions > 0) {
    console.error(
      "Backfill incomplete: set GUEST_TOKEN_PEPPER in the environment " +
        "and resolve credential collisions (rotate one side), then re-run.",
    );
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
