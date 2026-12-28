/**
 * Guest credentials at rest — deterministic derivation (2026-12-21,
 * ADR docs/adr-guest-credential-derivation.md, phase 1).
 *
 * A guest token / entry code is a show-many-times secret (organizer
 * re-copies the link, resend-my-link, entry card + QR, CSV), so
 * hash-only storage would break the guest journey. Instead nothing
 * usable is stored for a derived guest:
 *
 *   token     = base64url(HMAC-SHA256(pepper,
 *                 "seat-guest-token:v1:{guestId}:{tokenVersion}"))
 *   codeChars = 6 alphabet chars from HMAC-SHA256(pepper,
 *                 "seat-entry-code:v1:{guestId}:{codeVersion}")
 *   entryCode = "{eventInitials}-{chars4}-{chars2}" (prefix stored,
 *                 it is not secret; storing it means renaming the
 *                 event never changes a code already in a guest's
 *                 hand)
 *
 * The database holds only lookup hashes + version counters:
 * token_hash = SHA-256(token) (the token is 256-bit, a fast hash is
 * safe), entry_code_hash = HMAC-SHA256(pepper, code) (the code is
 * ~30-bit; the pepper is what makes a leaked hash unbruteforceable).
 * Re-display recomputes; revoke/rotate bumps the versions.
 *
 * The pepper is an operator-set environment secret
 * (GUEST_TOKEN_PEPPER, at least 32 characters; versioned as
 * GUEST_TOKEN_PEPPER_V2… with GUEST_TOKEN_PEPPER_CURRENT naming the
 * minting version, older peppers kept for recompute/verify). It is
 * never CRON_SECRET and never set by code. Production without a
 * pepper fails closed for MINTING (creation/rotation refuse with a
 * named error, never a plaintext fallback); existing guests keep
 * working — legacy rows verify against their plaintext during the
 * transition and derived tokens still resolve by SHA-256 lookup.
 * Dev/test derive with a fixed local pepper so tests and the local
 * demo never need env. Server-only: imports node:crypto + the DB.
 */
import { createHash, createHmac } from "node:crypto";
import { getDb, hasAmbientTransaction, row, rows, type DbAdapter } from "@/lib/db";
import { CODE_ALPHABET, entryCodePrefix } from "@/lib/tokens";

export const GUEST_TOKEN_PEPPER_ENV = "GUEST_TOKEN_PEPPER";
export const MIN_PEPPER_LENGTH = 32;
export const DEV_PEPPER = "seat-invitation-dev-only-guest-pepper-do-not-use-in-prod";

export interface Pepper {
  id: string;
  value: string;
}

export class GuestCredentialPepperError extends Error {
  constructor() {
    super(
      `${GUEST_TOKEN_PEPPER_ENV} is not set (or shorter than ` +
        `${MIN_PEPPER_LENGTH} characters): guest links cannot be ` +
        `created safely, so creation is refused rather than storing ` +
        `a usable token. The operator sets ${GUEST_TOKEN_PEPPER_ENV} ` +
        `in the deployment environment; existing guest links keep working.`,
    );
    this.name = "GuestCredentialPepperError";
  }
}

/** Every usable pepper in env, oldest first. Bare
 * GUEST_TOKEN_PEPPER is v1; GUEST_TOKEN_PEPPER_V2, _V3… are the
 * rotation successors. Short values are ignored (fail closed in
 * production, fixed local pepper outside it). */
export function configuredPeppers(
  env: Record<string, string | undefined> = process.env,
): Pepper[] {
  const byId = new Map<string, string>();
  // The public dev pepper is never a production secret, even if an
  // operator pastes it into the deployment env by mistake (F2).
  const usable = (v: string | undefined): v is string =>
    Boolean(v && v.length >= MIN_PEPPER_LENGTH
      && !(env.NODE_ENV === "production" && v === DEV_PEPPER));
  const bare = env[GUEST_TOKEN_PEPPER_ENV];
  if (usable(bare)) byId.set("v1", bare);
  for (const [key, value] of Object.entries(env)) {
    const m = /^GUEST_TOKEN_PEPPER_V(\d+)$/.exec(key);
    // Bare GUEST_TOKEN_PEPPER IS v1: a conflicting _V1 alias must
    // never silently replace the pepper existing v1 guests were
    // minted under (their codes would stop verifying and their
    // links stop re-displaying). First wins; the readiness check
    // names the conflict for the operator (REC-6 lane A).
    if (m && usable(value) && !byId.has(`v${m[1]}`)) {
      byId.set(`v${m[1]}`, value);
    }
  }
  const peppers = [...byId.entries()]
    .map(([id, value]) => ({ id, value }))
    .sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
  // Fixed local pepper ONLY in explicit development/test (F2). An
  // operator shell with NODE_ENV unset gets none, so a backfill run
  // there cannot silently hash under the public dev value and fake
  // the phase-2 gate.
  if (peppers.length === 0
    && (env.NODE_ENV === "development" || env.NODE_ENV === "test")) {
    return [{ id: "v1", value: DEV_PEPPER }];
  }
  return peppers;
}

/** The pepper new credentials are minted under, or null (fail
 * closed). GUEST_TOKEN_PEPPER_CURRENT names it during rotation;
 * otherwise the highest configured version mints. */
export function currentPepper(
  env: Record<string, string | undefined> = process.env,
): Pepper | null {
  const peppers = configuredPeppers(env);
  if (peppers.length === 0) return null;
  const wanted = env.GUEST_TOKEN_PEPPER_CURRENT;
  if (wanted) return peppers.find((p) => p.id === wanted) ?? null;
  return peppers[peppers.length - 1];
}

export function requireCurrentPepper(): Pepper {
  const pepper = currentPepper();
  if (!pepper) throw new GuestCredentialPepperError();
  return pepper;
}


function pepperById(id: string | null | undefined): Pepper | null {
  if (!id) return null;
  return configuredPeppers().find((p) => p.id === id) ?? null;
}

export function deriveGuestToken(
  pepper: string, guestId: string, tokenVersion: number,
): string {
  return createHmac("sha256", pepper)
    .update(`seat-guest-token:v1:${guestId}:${tokenVersion}`)
    .digest("base64url");
}

export function deriveEntryCode(
  pepper: string, guestId: string, codeVersion: number, prefix: string,
): string {
  // Rejection sampling (bytes < 248 = 31*8) so every alphabet char
  // is equiprobable; a counter block extends the stream if a block
  // runs dry (probability negligible, loop bounded).
  let chars = "";
  for (let block = 0; chars.length < 6 && block < 8; block++) {
    const bytes = createHmac("sha256", pepper)
      .update(`seat-entry-code:v1:${guestId}:${codeVersion}:${block}`)
      .digest();
    for (const b of bytes) {
      if (b < 248 && chars.length < 6) chars += CODE_ALPHABET[b % 31];
    }
  }
  return `${prefix}-${chars.slice(0, 4)}-${chars.slice(4, 6)}`;
}

export function tokenLookupHash(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function entryCodeLookupHash(pepper: string, code: string): string {
  return createHmac("sha256", pepper)
    .update(`seat-entry-code-lookup:v1:${code}`)
    .digest("hex");
}

/** Lookup hashes to try for a presented entry code: one per
 * configured pepper (rotation-safe). Empty in production without a
 * pepper — the legacy plaintext fallback is then the only path, so
 * existing codes keep working and derived codes fail closed. */
export function entryCodeLookupCandidates(code: string): string[] {
  return configuredPeppers().map((p) => entryCodeLookupHash(p.value, code));
}

export interface GuestCredentialColumns {
  token: string;
  entryCode: string;
  tokenHash: string;
  entryCodeHash: string;
  tokenVersion: number;
  codeVersion: number;
  pepperId: string;
  entryCodePrefix: string;
}

const MAX_VERSION_TRIES = 32;

/**
 * Does this database carry the 052 columns? Migration tests build
 * guests on partially-migrated databases (000-only, pre-010/016/020)
 * exactly as an old production database would look mid-upgrade, so
 * minting must tolerate that schema outside production. In
 * production a pre-052 schema fails closed (applyGuestCredentials)
 * rather than silently storing a usable credential — deploy order
 * is migrate, then serve.
 */
export async function hasCredentialColumns(tx: DbAdapter): Promise<boolean> {
  if (tx.kind === "pg") {
    const r = await tx.prepare(
      `SELECT 1 FROM information_schema.columns
       WHERE table_name = 'guests' AND column_name = 'token_hash'`,
    ).get();
    return Boolean(r);
  }
  const cols = rows<{ name: string }>(
    await tx.prepare(`PRAGMA table_info(guests)`).all(),
  );
  return cols.some((c) => c.name === "token_hash");
}

/**
 * Claim the NEXT credential versions for an existing guest
 * (revoke/rotate): the counters increment in the row itself and
 * RETURNING hands back the versions THIS rotation landed — the
 * webhook secret-rotation precedent. Reading the versions and
 * adding 1 in JS let two concurrent revokes on Postgres both mint
 * version N+1: identical token + entry code, so the second revoke
 * never invalidated the credential the first handed out. The
 * single UPDATE takes the row lock, so a racing revoke waits,
 * then increments the committed value and mints a different
 * credential. Pre-052 schema (migration tests only, SQLite
 * serialises writers with BEGIN IMMEDIATE) has no counters to
 * increment, so the caller's read versions + 1 stand.
 */
export async function claimNextGuestCredentialVersions(
  tx: DbAdapter,
  guestId: string,
  current: { tokenVersion: number; codeVersion: number },
): Promise<{ tokenVersion: number; codeVersion: number }> {
  if (!(await hasCredentialColumns(tx))) {
    return {
      tokenVersion: current.tokenVersion + 1,
      codeVersion: current.codeVersion + 1,
    };
  }
  const bumped = row<{ token_version: number; code_version: number }>(
    await tx.prepare(
      `UPDATE guests
       SET token_version = token_version + 1,
           code_version = code_version + 1
       WHERE id = ?
       RETURNING token_version, code_version`,
    ).get(guestId),
  );
  if (!bumped) throw new Error("Guest not found");
  return {
    tokenVersion: Number(bumped.token_version),
    codeVersion: Number(bumped.code_version),
  };
}

/** Which credential a unique-violation names, from the structured
 * part of the driver message (pg `Key (entry_code_hash)=…` /
 * constraint name, SQLite `UNIQUE constraint failed:
 * guests.entry_code_hash`). The free-text tail can quote the whole
 * statement, so substring search over the full message would match
 * both columns; unrecognised shapes bump both — always safe, one
 * extra version. Null when the error is not a unique violation. */
function collidedCredential(err: unknown): "token" | "code" | "both" | null {
  const e = err as { code?: unknown; message?: unknown };
  const message = typeof e?.message === "string" ? e.message : "";
  if (e?.code !== "23505" && !/duplicate key|UNIQUE constraint/i.test(message)) {
    return null;
  }
  const named =
    /Key \((entry_code_hash|token_hash|entry_code|token)\)/.exec(message)?.[1]
    ?? /UNIQUE constraint failed: guests\.(\w+)/.exec(message)?.[1]
    ?? /unique constraint "?(uq_guests_\w+|guests_\w+_key)"?/.exec(message)?.[1]
    ?? "";
  if (named.includes("entry_code")) return "code";
  if (named.includes("token")) return "token";
  return "both";
}

/**
 * Write minted credentials onto a guest row. Normal path: hashes +
 * counters, plaintext columns cleared. Pre-052 schema (migration
 * tests only): plaintext columns, and only outside production.
 *
 * Two race guards, both single-statement:
 * - Version guard (`token_version <= ? AND code_version <= ?`): a
 *   stale apply can never resurrect a credential a newer rotation
 *   already replaced — the write simply lands on no row. New
 *   guests sit at version 0 and every mint is >= 1, so creation
 *   paths are unaffected.
 * - Collision bump+retry: allocation clash-checks with a SELECT,
 *   so a credential minted by a racing transaction (invisible to
 *   that SELECT) collides on the unique hash index here. That
 *   used to fail the caller's whole transaction — a guest import
 *   or registration dying because two entry codes derived alike.
 *   Now the write runs under a savepoint (a failed statement
 *   poisons a Postgres transaction; ROLLBACK TO SAVEPOINT is what
 *   makes retry inside the same transaction possible), the
 *   collided version bumps, the credential re-derives, and the
 *   write retries — bounded like allocation. `cred` is updated in
 *   place and returned, so the caller always holds the credential
 *   that actually landed.
 */
export async function applyGuestCredentials(
  tx: DbAdapter, guestId: string, cred: GuestCredentialColumns,
): Promise<GuestCredentialColumns> {
  const derived = await hasCredentialColumns(tx);
  if (!derived && process.env.NODE_ENV === "production") {
    throw new Error(
      "guests credential columns missing (migration 052 not applied): " +
        "refusing to store a usable guest credential",
    );
  }
  const write = async (): Promise<void> => {
    if (derived) {
      await tx.prepare(
        `UPDATE guests SET token = NULL, entry_code = NULL, token_hash = ?,
           entry_code_hash = ?, token_version = ?, code_version = ?,
           pepper_id = ?, entry_code_prefix = ?
         WHERE id = ? AND token_version <= ? AND code_version <= ?`,
      ).run(cred.tokenHash, cred.entryCodeHash, cred.tokenVersion,
        cred.codeVersion, cred.pepperId, cred.entryCodePrefix, guestId,
        cred.tokenVersion, cred.codeVersion);
      return;
    }
    await tx.prepare(
      `UPDATE guests SET token = ?, entry_code = ? WHERE id = ?`,
    ).run(cred.token, cred.entryCode, guestId);
  };
  // Outside a transaction a failed statement poisons nothing and
  // the retry needs no savepoint (and Postgres refuses SAVEPOINT
  // there); every production caller applies inside withTransaction.
  let savepoint = hasAmbientTransaction();
  for (let tries = 0; ; tries++) {
    if (savepoint) {
      try {
        await tx.exec(`SAVEPOINT guest_credential_apply`);
      } catch (err) {
        // pg-mem (tests) cannot parse SAVEPOINT and also never
        // poisons a transaction, so the retry is equivalent there
        // without one — the lockOperationId missing-function
        // precedent. Real Postgres and SQLite both support
        // SAVEPOINT inside a transaction, so this branch is
        // unreachable in production; any other failure throws.
        const message = err instanceof Error ? err.message : "";
        if (!/failed to parse/i.test(message)
          || !message.includes("SAVEPOINT guest_credential_apply")) {
          throw err;
        }
        savepoint = false;
      }
    }
    try {
      await write();
      if (savepoint) await tx.exec(`RELEASE SAVEPOINT guest_credential_apply`);
      return cred;
    } catch (err) {
      const collided = collidedCredential(err);
      if (!collided || tries >= MAX_VERSION_TRIES) throw err;
      if (savepoint) {
        await tx.exec(`ROLLBACK TO SAVEPOINT guest_credential_apply`);
        await tx.exec(`RELEASE SAVEPOINT guest_credential_apply`);
      }
      const pepper = pepperById(cred.pepperId);
      if (!pepper) throw err;
      if (collided === "token" || collided === "both") {
        cred.tokenVersion++;
        cred.token = deriveGuestToken(pepper.value, guestId, cred.tokenVersion);
        cred.tokenHash = tokenLookupHash(cred.token);
      }
      if (collided === "code" || collided === "both") {
        cred.codeVersion++;
        cred.entryCode = deriveEntryCode(
          pepper.value, guestId, cred.codeVersion, cred.entryCodePrefix,
        );
        cred.entryCodeHash = entryCodeLookupHash(pepper.value, cred.entryCode);
      }
    }
  }
}

/**
 * Mint derived credentials for a guest inside the caller's
 * transaction, bumping a version counter past any lookup-hash (or
 * legacy plaintext) collision. Bounded: 32 tries of a 256-bit /
 * ~30-bit space is a proof of impossibility, not a hope — exhausting
 * it throws and rolls the transaction back rather than minting a
 * duplicate door code.
 */
export async function allocateGuestCredentials(
  tx: DbAdapter,
  input: {
    guestId: string;
    eventName: string;
    tokenVersion?: number;
    codeVersion?: number;
    excludeGuestId?: string;
  },
): Promise<GuestCredentialColumns> {
  const pepper = requireCurrentPepper();
  const prefix = entryCodePrefix(input.eventName);
  const derived = await hasCredentialColumns(tx);
  const exclude = input.excludeGuestId ?? "";
  let tokenVersion = input.tokenVersion ?? 1;
  let token = "";
  let tokenHash = "";
  for (let tries = 0; ; tries++) {
    if (tries >= MAX_VERSION_TRIES) throw new Error("guest token allocation exhausted");
    token = deriveGuestToken(pepper.value, input.guestId, tokenVersion);
    tokenHash = tokenLookupHash(token);
    const clash = derived
      ? await tx.prepare(
          `SELECT 1 FROM guests WHERE (token_hash = ? OR token = ?) AND id != ?`,
        ).get(tokenHash, token, exclude)
      : await tx.prepare(
          `SELECT 1 FROM guests WHERE token = ? AND id != ?`,
        ).get(token, exclude);
    if (!clash) break;
    tokenVersion++;
  }
  let codeVersion = input.codeVersion ?? 1;
  let entryCode = "";
  let entryCodeHash = "";
  for (let tries = 0; ; tries++) {
    if (tries >= MAX_VERSION_TRIES) throw new Error("entry code allocation exhausted");
    entryCode = deriveEntryCode(pepper.value, input.guestId, codeVersion, prefix);
    entryCodeHash = entryCodeLookupHash(pepper.value, entryCode);
    // Clash-check under EVERY configured pepper (F1): lookup tries
    // all peppers, so a code hashed under an older pepper would
    // resolve to that guest at the door — wrong-person check-in
    // after rotation if allocation only checked the minting pepper.
    const candidates = entryCodeLookupCandidates(entryCode);
    const clash = derived
      ? await tx.prepare(
          `SELECT 1 FROM guests WHERE (entry_code_hash IN (${candidates.map(() => "?").join(",")}) OR entry_code = ?) AND id != ?`,
        ).get(...candidates, entryCode, exclude)
      : await tx.prepare(
          `SELECT 1 FROM guests WHERE entry_code = ? AND id != ?`,
        ).get(entryCode, exclude);
    if (!clash) break;
    codeVersion++;
  }
  return {
    token, entryCode, tokenHash, entryCodeHash,
    tokenVersion, codeVersion, pepperId: pepper.id, entryCodePrefix: prefix,
  };
}

/**
 * The displayable credentials for a guest row: legacy plaintext
 * while the row still carries it (transition), otherwise recomputed
 * from id + versions + the row's pepper. Null when the pepper is
 * unavailable (production before the operator sets it) — display
 * fails closed, token lookup by hash still works.
 */
export function resolveGuestCredentials(r: Record<string, unknown>): {
  token: string | null;
  entryCode: string | null;
} {
  const legacyToken = (r.token as string | null) ?? null;
  const legacyCode = (r.entry_code as string | null) ?? null;
  const pepper = pepperById(r.pepper_id as string | null);
  const guestId = r.id as string | undefined;
  // Per field (REC-6 lane A): a partial-legacy row (one plaintext
  // column retained, the other cleared) still recomputes the
  // cleared side instead of displaying nothing. Derivation only
  // at version >= 1 — allocation starts at 1, so a version-0
  // derived display could never match the stored lookup hash;
  // showing it would hand out a dead link. Fail closed instead.
  const tokenVersion = Number(r.token_version ?? 0);
  const codeVersion = Number(r.code_version ?? 0);
  return {
    token: legacyToken ?? (pepper && guestId && tokenVersion >= 1
      ? deriveGuestToken(pepper.value, guestId, tokenVersion)
      : null),
    entryCode: legacyCode ?? (pepper && guestId && codeVersion >= 1
      ? deriveEntryCode(
          pepper.value, guestId, codeVersion,
          (r.entry_code_prefix as string | null) ?? "XX",
        )
      : null),
  };
}

/**
 * Backfill lookup hashes for legacy plaintext rows (operator script
 * scripts/backfill-guest-credentials.ts; also the lazy per-row path
 * in the guests feature). Idempotent; plaintext columns are NOT
 * cleared here — that is the phase-2 contract, after the operator
 * confirms the pepper in production (see ADR). Entry-code hashes
 * need a pepper; without one they are skipped and counted, never
 * faked with an unpeppered hash of a ~30-bit code.
 */
export async function backfillGuestCredentialHashes(): Promise<{
  tokenHashes: number;
  entryCodeHashes: number;
  entryCodesSkippedNoPepper: number;
  entryCodeCollisions: number;
  tokenCollisions: number;
}> {
  const db = await getDb();
  const legacy = rows<{ id: string; token: string | null; entry_code: string | null;
    token_hash: string | null; entry_code_hash: string | null }>(
    await db.prepare(
      `SELECT id, token, entry_code, token_hash, entry_code_hash FROM guests
       WHERE (token IS NOT NULL AND token_hash IS NULL)
          OR (entry_code IS NOT NULL AND entry_code_hash IS NULL)`,
    ).all(),
  );
  const pepper = currentPepper();
  let tokenHashes = 0;
  let entryCodeHashes = 0;
  let entryCodesSkippedNoPepper = 0;
  let entryCodeCollisions = 0;
  let tokenCollisions = 0;
  for (const g of legacy) {
    if (g.token && !g.token_hash) {
      try {
        tokenHashes += (await db.prepare(
          // Plaintext-unchanged guard: a credential rotated between
          // SELECT and UPDATE must never receive the old hash.
          `UPDATE guests SET token_hash = ? WHERE id = ? AND token = ? AND token_hash IS NULL`,
        ).run(tokenLookupHash(g.token), g.id, g.token)).changes;
      } catch (err) {
        // Another guest already holds this token's lookup hash
        // (e.g. minted derived while this guest was tombstoned,
        // then restored legacy). Count and continue (REC-6 lane
        // A): one collision must not abort the whole operator
        // run and lose every count behind it. The script exits
        // non-zero and readiness keeps the gate shut until the
        // operator rotates the legacy guest (the token string is
        // the hash holder's credential, so hash-first lookup
        // resolves to the holder — never leave this state live).
        if (!collidedCredential(err)) throw err;
        tokenCollisions++;
      }
    }
    if (g.entry_code && !g.entry_code_hash) {
      if (!pepper) {
        entryCodesSkippedNoPepper++;
      } else {
        // Collision check under every pepper + legacy plaintext
        // (F1): writing this hash when another guest already holds
        // the same code would make one door code resolve to two
        // people. Counted and left unwritten for the operator.
        const candidates = entryCodeLookupCandidates(g.entry_code);
        const clash = await db.prepare(
          `SELECT 1 FROM guests WHERE id != ? AND (entry_code_hash IN (${candidates.map(() => "?").join(",")}) OR entry_code = ?)`,
        ).get(g.id, ...candidates, g.entry_code);
        if (clash) {
          entryCodeCollisions++;
        } else {
          try {
            entryCodeHashes += (await db.prepare(
              `UPDATE guests SET entry_code_hash = ? WHERE id = ? AND entry_code = ? AND entry_code_hash IS NULL`,
            ).run(entryCodeLookupHash(pepper.value, g.entry_code), g.id, g.entry_code)).changes;
          } catch (err) {
            // Racing writer landed the same hash after the clash
            // check: same counted-collision contract as tokens.
            if (!collidedCredential(err)) throw err;
            entryCodeCollisions++;
          }
        }
      }
    }
  }
  return {
    tokenHashes, entryCodeHashes, entryCodesSkippedNoPepper,
    entryCodeCollisions, tokenCollisions,
  };
}

/** One legacy row's lazy backfill after a successful plaintext
 * verify, so the next lookup is hash-first. Best-effort by design:
 * a failed backfill never fails the guest's open/door scan. */
export async function lazyBackfillGuestHashes(
  r: Record<string, unknown>,
): Promise<void> {
  try {
    const db = await getDb();
    const token = r.token as string | null;
    if (token && !r.token_hash) {
      await db.prepare(
        `UPDATE guests SET token_hash = ? WHERE id = ? AND token = ? AND token_hash IS NULL`,
      ).run(tokenLookupHash(token), r.id as string, token);
    }
    const code = r.entry_code as string | null;
    const pepper = currentPepper();
    if (code && !r.entry_code_hash && pepper) {
      await db.prepare(
        `UPDATE guests SET entry_code_hash = ? WHERE id = ? AND entry_code = ? AND entry_code_hash IS NULL`,
      ).run(entryCodeLookupHash(pepper.value, code), r.id as string, code);
    }
  } catch {
    // Pre-052 database or a racing writer: the verify already
    // succeeded; backfill retries on the next lookup / operator run.
  }
}

