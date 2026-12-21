/**
 * Operator backfill for migration 052 (guest credential derivation,
 * phase 1): fill token_hash / entry_code_hash for legacy plaintext
 * guest rows so lookups go hash-first. Idempotent; never clears
 * plaintext (that is the phase-2 contract — see
 * docs/adr-guest-credential-derivation.md).
 *
 * Run with the production pepper in the environment:
 *   GUEST_TOKEN_PEPPER=… npx tsx scripts/backfill-guest-credentials.ts
 * (DATABASE_URL / DATABASE_PATH select the database, as the server.)
 * Entry-code hashes are skipped and counted when no pepper is
 * configured — an unpeppered hash of a ~30-bit code would be
 * brute-forceable, so it is never written.
 */
import { closeDb } from "../src/lib/db";
import { backfillGuestCredentialHashes } from "../src/lib/guest-credentials";

async function main(): Promise<void> {
  const report = await backfillGuestCredentialHashes();
  console.log(
    `Backfilled ${report.tokenHashes} token hash(es), ` +
      `${report.entryCodeHashes} entry-code hash(es); ` +
      `${report.entryCodesSkippedNoPepper} entry code(s) skipped ` +
      `(no pepper configured), ${report.entryCodeCollisions} ` +
      `collision(s) left unwritten. Plaintext columns untouched (phase 2).`,
  );
  await closeDb();
  // Loud, not silent (F1/F2): a backfill that skipped for want of a
  // configured pepper, or left collisions, has NOT satisfied the
  // phase-2 gate — the operator must see a failing exit.
  if (report.entryCodesSkippedNoPepper > 0 || report.entryCodeCollisions > 0) {
    console.error(
      "Backfill incomplete: set GUEST_TOKEN_PEPPER in the environment " +
        "and resolve entry-code collisions, then re-run.",
    );
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
