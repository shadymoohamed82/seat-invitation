/**
 * Guest Token HIGH — operator phase-2 readiness, counts only
 * (REC-6 lane A; ADR docs/adr-guest-credential-derivation.md).
 *
 * Phase 1 (migration 052) narrowed the HIGH; it closes only when
 * the operator has set the pepper in production, backfilled every
 * legacy hash, soaked, decided legacy re-display, and run the
 * phase-2 contract + backup rotation. This report is the provable
 * gate for the first steps: read-only, and it never returns a
 * token, entry code, hash or pepper value — counts, pepper
 * version ids, env var NAMES and blocker codes only, so it is
 * safe to paste into a report or CI log.
 *
 * `phase2GateReady` means backfill/soak evidence is complete
 * (schema 052 present, a usable current pepper that is not the
 * public dev value, no unusable/conflicting pepper env, zero
 * missing lookup hashes, zero derived guests whose pepper is not
 * configured). It does NOT mean the HIGH is closed: legacy
 * plaintext and pre-052 tombstone plaintext are reported for the
 * contract decision, and old backups still hold legacy plaintext
 * until retention rotates. Server-only.
 */
import { getDb, row, rows } from "@/lib/db";
import {
  configuredPeppers, currentPepper, DEV_PEPPER,
  GUEST_TOKEN_PEPPER_ENV, hasCredentialColumns, MIN_PEPPER_LENGTH,
} from "@/lib/guest-credentials";

/** Pepper env problems, names only — never values (REC-6 lane A).
 * A configured-but-unusable pepper (too short, or the public dev
 * value in production) is silently ignored by configuredPeppers,
 * which is fail-closed for minting but invisible to the operator;
 * a bare/_V1 conflict means one of the two values is not the v1
 * pepper existing guests were minted under. The readiness report
 * (guest-credential-readiness.ts) surfaces both. */
export function pepperEnvIssues(
  env: Record<string, string | undefined> = process.env,
): { unusablePepperEnv: string[]; pepperV1Conflict: boolean } {
  const unusablePepperEnv: string[] = [];
  for (const [key, value] of Object.entries(env)) {
    if (!/^GUEST_TOKEN_PEPPER(_V\d+)?$/.test(key) || !value) continue;
    if (value.length < MIN_PEPPER_LENGTH
      || (env.NODE_ENV === "production" && value === DEV_PEPPER)) {
      unusablePepperEnv.push(key);
    }
  }
  const bare = env[GUEST_TOKEN_PEPPER_ENV];
  const alias = env.GUEST_TOKEN_PEPPER_V1;
  return {
    unusablePepperEnv: unusablePepperEnv.sort(),
    pepperV1Conflict: Boolean(bare && alias && bare !== alias),
  };
}

export interface GuestCredentialReadiness {
  schema052: boolean;
  /** Pepper version ids configured (e.g. ["v1","v2"]), never values. */
  peppersConfigured: string[];
  currentPepperId: string | null;
  /** True when only the public dev pepper is in play (dev/test). */
  usingDevPepper: boolean;
  unusablePepperEnv: string[];
  pepperV1Conflict: boolean;
  guestsTotal: number;
  /** Guests still carrying a usable plaintext token/entry code. */
  legacyPlaintextGuests: number;
  missingTokenHashes: number;
  missingEntryCodeHashes: number;
  /** Derived guests whose pepper_id names no configured pepper:
   * their codes cannot verify and links cannot re-display. */
  derivedGuestsPepperMissing: number;
  /** Hash-only guests with no pepper_id at all (inconsistent row). */
  derivedGuestsNoPepperId: number;
  /** Tombstone keys that are not 64-hex lookup hashes — suspect
   * pre-052 plaintext keys (real tokens are 43 chars). */
  tombstonePlaintextKeys: number;
  /** deleted_guests snapshots carrying plaintext credential keys. */
  tombstoneSnapshotPlaintext: number;
  phase2GateReady: boolean;
  blockers: string[];
}

async function count(sql: string, ...params: unknown[]): Promise<number> {
  const db = await getDb();
  const r = row<{ n: number }>(await db.prepare(sql).get(...params));
  return Number(r?.n ?? 0);
}

export async function guestCredentialReadiness(
  env: Record<string, string | undefined> = process.env,
): Promise<GuestCredentialReadiness> {
  const db = await getDb();
  const schema052 = await hasCredentialColumns(db);
  const peppers = configuredPeppers(env);
  const current = currentPepper(env);
  const { unusablePepperEnv, pepperV1Conflict } = pepperEnvIssues(env);
  // configuredPeppers falls back to the public dev value only in
  // explicit development/test with nothing usable configured.
  const usingDevPepper = peppers.length > 0
    && unusablePepperEnv.length === 0
    && !Object.keys(env).some((k) => /^GUEST_TOKEN_PEPPER(_V\d+)?$/.test(k)
      && env[k])
    && (env.NODE_ENV === "development" || env.NODE_ENV === "test");

  const guestsTotal = await count(`SELECT COUNT(*) AS n FROM guests`);
  const legacyPlaintextGuests = await count(
    `SELECT COUNT(*) AS n FROM guests
     WHERE token IS NOT NULL OR entry_code IS NOT NULL`,
  );
  let missingTokenHashes = 0;
  let missingEntryCodeHashes = 0;
  let derivedGuestsPepperMissing = 0;
  let derivedGuestsNoPepperId = 0;
  if (schema052) {
    missingTokenHashes = await count(
      `SELECT COUNT(*) AS n FROM guests
       WHERE token IS NOT NULL AND token_hash IS NULL`,
    );
    missingEntryCodeHashes = await count(
      `SELECT COUNT(*) AS n FROM guests
       WHERE entry_code IS NOT NULL AND entry_code_hash IS NULL`,
    );
    derivedGuestsNoPepperId = await count(
      `SELECT COUNT(*) AS n FROM guests
       WHERE token IS NULL AND token_hash IS NOT NULL
         AND pepper_id IS NULL`,
    );
    const byPepper = rows<{ pepper_id: string; n: number }>(
      await db.prepare(
        `SELECT pepper_id, COUNT(*) AS n FROM guests
         WHERE pepper_id IS NOT NULL GROUP BY pepper_id`,
      ).all(),
    );
    const configured = new Set(peppers.map((p) => p.id));
    derivedGuestsPepperMissing = byPepper
      .filter((r) => !configured.has(r.pepper_id))
      .reduce((sum, r) => sum + Number(r.n), 0);
  }
  const tombstonePlaintextKeys =
    await count(
      `SELECT COUNT(*) AS n FROM deleted_guests WHERE LENGTH(token) <> 64`,
    ) + await count(
      `SELECT COUNT(*) AS n FROM deleted_event_invites
       WHERE LENGTH(token) <> 64`,
    );
  const tombstoneSnapshotPlaintext = await count(
    `SELECT COUNT(*) AS n FROM deleted_guests
     WHERE snapshot LIKE '%"token":%'
        OR snapshot LIKE '%"entryCode":%'`,
  );

  const blockers: string[] = [];
  if (!schema052) blockers.push("migration-052-not-applied");
  if (!current) blockers.push("no-usable-current-pepper");
  if (usingDevPepper) blockers.push("dev-pepper-only");
  if (unusablePepperEnv.length > 0) blockers.push("unusable-pepper-env");
  if (pepperV1Conflict) blockers.push("pepper-v1-conflict");
  if (missingTokenHashes > 0) blockers.push("missing-token-hashes");
  if (missingEntryCodeHashes > 0) blockers.push("missing-entry-code-hashes");
  if (derivedGuestsPepperMissing > 0) blockers.push("derived-pepper-missing");
  if (derivedGuestsNoPepperId > 0) blockers.push("derived-no-pepper-id");

  return {
    schema052,
    peppersConfigured: peppers.map((p) => p.id),
    currentPepperId: current?.id ?? null,
    usingDevPepper,
    unusablePepperEnv,
    pepperV1Conflict,
    guestsTotal,
    legacyPlaintextGuests,
    missingTokenHashes,
    missingEntryCodeHashes,
    derivedGuestsPepperMissing,
    derivedGuestsNoPepperId,
    tombstonePlaintextKeys,
    tombstoneSnapshotPlaintext,
    phase2GateReady: blockers.length === 0,
    blockers,
  };
}
