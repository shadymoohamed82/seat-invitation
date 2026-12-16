/**
 * Host accounts + sessions (v2.11, architecture round Phase 3 —
 * proposal 2, option A, hand-rolled DB sessions).
 *
 * WHY HAND-ROLLED, AND WHAT IT IS (the proposal's honest conclusion):
 * opaque DB sessions are simpler to revoke than JWTs (a row delete)
 * and there is no cross-service case; scrypt comes from node:crypto
 * (built-in, no native hasher, no new dependency); no vendor, no paid
 * service (cost rule). Better Auth stays the fallback if Shady wants
 * organisations / social login later — it can replace this file
 * without changing the RBAC matrix in auth-middleware.ts.
 *
 * THE MODEL — additive, never mandatory:
 * - Accounts are OPTIONAL. Creating an event never requires one; a
 *   host with only a secret link or recovery code keeps working
 *   exactly as before. Claiming an event into an account is a
 *   host-initiated action (prove the secret link or recovery code);
 *   claiming does NOT retire the secret link, recovery code or
 *   deputy — they all keep working after the claim.
 * - One account = one email + password. One deputy per event
 *   (unchanged). Auto-approve-clean stays OFF (unchanged).
 * - Passwords: scrypt (N=16384, r=8, p=1, 64-byte key — login is
 *   ~100 ms on serverless, not seconds). Only the hash is stored,
 *   in `scrypt$v1$<N>$<r>$<p>$<salt hex>$<hash hex>` form.
 *   Passwords and hashes are never logged.
 * - Sessions: opaque 256-bit random tokens, only the SHA-256 hash
 *   stored (a leaked database hands out no sessions). Cookie is
 *   httpOnly + Secure (production) + SameSite=Lax, 30-day expiry,
 *   sliding (extended on verify while more than 7 days remain).
 *   Revocation is a row delete — per device, or all devices at once.
 * - CSRF: double-submit, per session. The CSRF token is a second
 *   random token: its SHA-256 hash is stored on the session row, the
 *   raw token rides in a readable `si_csrf` cookie, and a cookie-auth
 *   mutation must send the same value in the `x-csrf-token` header
 *   (see auth-middleware.ts). Secret-link / deputy / demo callers
 *   never need it — their credential is per-request, not an ambient
 *   cookie, so CSRF (which exploits ambient cookie auth) does not
 *   apply to them.
 * - Password reset, no-email bridge: there is no email sending in
 *   this product (automatic sending is out of scope), so an email
 *   reset link is impossible. Instead every account gets a
 *   12-character reset code at registration, shown ONCE (the same
 *   pattern as the event recovery code). Anyone holding the code can
 *   reset the password — that is WEAKER than email reset, and it is
 *   documented as such wherever the code is shown. Using the code
 *   clears it (single-use) and revokes every session. A signed-in
 *   host can mint a fresh code from their account panel.
 *
 * RATE LIMITING (per-account keying, proposal 3 step 4): the key
 * format `{preset}:{scope}:{identity}` is extensible — when a
 * request carries a valid session, api.ts keys the bucket
 * `account:<id>` instead of the client IP (see accountIdFromCookie).
 * Login has its own per-email bucket (5/min) on top of the per-IP
 * auth bucket, so one rotating-IP attacker cannot brute-force one
 * account, and one office NAT does not share a login bucket.
 */
import crypto from "node:crypto";
import { promisify } from "node:util";
import type { NextResponse } from "next/server";
import { getDb, hasAmbientTransaction, row, rows, withTransaction, nowIso } from "./db";
import { accountAuthorityEnabled } from "./shared/account-authority-mode";
import { newId, newToken } from "./tokens";
import { recordAudit } from "./audit";
import { sanitizeText } from "./sanitize";

/**
 * Promisified scrypt. @types/node only types the 3-argument form
 * (password, salt, keylen), so the 4-argument form with options is
 * cast explicitly — the runtime accepts it (scrypt(password, salt,
 * keylen, options, callback) is the documented signature).
 */
const scryptAsync = promisify(crypto.scrypt) as (
  password: string | Buffer,
  salt: string | Buffer,
  keylen: number,
  options: crypto.ScryptOptions,
) => Promise<Buffer>;

/** Session cookie (httpOnly) + CSRF cookie (readable by the client). */
export const SESSION_COOKIE = "si_session";
export const CSRF_COOKIE = "si_csrf";
export const CSRF_HEADER = "x-csrf-token";

/** 30 days, in milliseconds. */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Sliding extension: extend while fewer than 7 days remain. */
const SLIDING_REMAINING_MS = 7 * 24 * 60 * 60 * 1000;

const isProduction = process.env.NODE_ENV === "production";

function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

/** Constant-time compare of two hex digests (false on length mismatch). */
function hashesEqual(aHex: string, bHex: string): boolean {
  const a = Buffer.from(aHex, "hex");
  const b = Buffer.from(bHex, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/* ------------------------------------------------------------------ */
/* Passwords (scrypt)                                                  */
/* ------------------------------------------------------------------ */

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

/** `scrypt$v1$<N>$<r>$<p>$<salt hex>$<hash hex>` — the only stored form. */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const hash = (await scryptAsync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  })) as Buffer;
  return `scrypt$v1$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString("hex")}$${hash.toString("hex")}`;
}

/** False for a wrong password AND for a malformed stored hash. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 7 || parts[0] !== "scrypt" || parts[1] !== "v1") return false;
  const n = Number(parts[2]);
  const r = Number(parts[3]);
  const p = Number(parts[4]);
  // Hard-A: only the parameter shape hashPassword mints is honoured. A malformed/tampered stored row (tiny key, huge N) must neither
  // weaken the compare nor turn login into a CPU/memory DoS.
  if (n !== SCRYPT_N || r !== SCRYPT_R || p !== SCRYPT_P) return false;
  try {
    const salt = Buffer.from(parts[5], "hex");
    const expected = Buffer.from(parts[6], "hex");
    if (salt.length !== 16 || expected.length !== SCRYPT_KEYLEN) return false;
    const hash = (await scryptAsync(password, salt, expected.length, {
      N: n,
      r,
      p,
    })) as Buffer;
    if (hash.length !== expected.length) return false;
    return crypto.timingSafeEqual(hash, expected);
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Reset code (no-email bridge — see the file header)                  */
/* ------------------------------------------------------------------ */

const RESET_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function newResetCode(): string {
  const bytes = crypto.randomBytes(12);
  const chars = Array.from(bytes, (b) => RESET_ALPHABET[b % RESET_ALPHABET.length]);
  return `${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}-${chars.slice(8, 12).join("")}`;
}

function hashResetCode(code: string): string {
  return sha256Hex(code.replace(/[\s-]/g, "").toUpperCase());
}

function verifyResetCode(code: string, storedHash: string | null): boolean {
  if (!code || !storedHash) return false;
  return hashesEqual(hashResetCode(code), storedHash);
}

/* ------------------------------------------------------------------ */
/* Accounts                                                            */
/* ------------------------------------------------------------------ */

export interface HostAccount {
  id: string;
  email: string;
  createdAt: string;
}

/** The public shape — never carries a hash, a token or a reset code. */
export function publicAccount(a: { id: string; email: string; created_at: string }): HostAccount {
  return { id: a.id, email: a.email, createdAt: a.created_at };
}

/** Normalised email: trimmed + lower-cased. The stored form, always. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function getAccountByEmail(email: string): Promise<
  | (HostAccount & { passwordHash: string; resetCodeHash: string | null })
  | null
> {
  const found = row<Record<string, unknown>>(
    await (await getDb())
      .prepare(`SELECT * FROM host_accounts WHERE email = ?`)
      .get(normalizeEmail(email)),
  );
  if (!found) return null;
  return {
    id: found.id as string,
    email: found.email as string,
    createdAt: found.created_at as string,
    passwordHash: found.password_hash as string,
    resetCodeHash: (found.reset_code_hash as string | null) ?? null,
  };
}

export async function getAccountById(id: string): Promise<HostAccount | null> {
  const found = row<Record<string, unknown>>(
    await (await getDb()).prepare(`SELECT * FROM host_accounts WHERE id = ?`).get(id),
  );
  if (!found) return null;
  return publicAccount(found as { id: string; email: string; created_at: string });
}

/**
 * Create an account. The email must already be normalised + validated
 * by the route (emailSchema). Returns the account and the reset code
 * ONCE — the caller must show it to the host now; only its hash is
 * stored. Throws when the email is taken (including a lost race —
 * the UNIQUE constraint is the backstop, and its error is translated
 * to the same clear message).
 */
export async function createAccount(
  email: string,
  password: string,
): Promise<{ account: HostAccount; resetCode: string }> {
  const clean = normalizeEmail(email);
  if (!clean || password.length < 12) {
    throw new Error("An email and a password of at least 12 characters are needed.");
  }
  if (await getAccountByEmail(clean)) {
    throw new Error("An account with this email already exists — sign in instead.");
  }
  const passwordHash = await hashPassword(password);
  const resetCode = newResetCode();
  const account: HostAccount = { id: newId(), email: clean, createdAt: nowIso() };
  try {
    await (await getDb())
      .prepare(
        `INSERT INTO host_accounts (id, email, password_hash, reset_code_hash, created_at) VALUES (?, ?, ?, ?, ?)`,
      )
      .run(account.id, clean, passwordHash, hashResetCode(resetCode), account.createdAt);
  } catch (err) {
    // Lost race against a concurrent registration for the same email.
    if (/UNIQUE|duplicate key/i.test(err instanceof Error ? err.message : "")) {
      throw new Error("An account with this email already exists — sign in instead.");
    }
    throw err;
  }
  // Better Auth staged (migration 034): the credential identity row mirrors the migration backfill so a later flag flip finds every
  // password account. Additive + invisible while the flag is off; host_accounts.password_hash stays the source of truth.
  try {
    await (await getDb())
      .prepare(
        `INSERT INTO account_identities (id, account_id, provider, provider_subject, password_hash, created_at, updated_at) VALUES (?, ?, 'credential', ?, ?, ?, ?)`,
      )
      .run(`cred-${account.id}`, account.id, account.id, passwordHash, account.createdAt, account.createdAt);
  } catch (err) {
    // Pre-034 database (deploy overlap / upgrade tests): the table does not exist yet and the migration backfill will add the row
    // when 034 applies. Registration must never break over it.
    if (!/no such table|relation .* does not exist/i.test(err instanceof Error ? err.message : "")) {
      throw err;
    }
  }
  return { account, resetCode };
}

/**
 * Email + password check. Returns the account on success, null on
 * failure — deliberately the SAME null for "no such email" and
 * "wrong password", so the route's generic 401 cannot be used to
 * enumerate registered emails.
 */
/** Well-formed hash of no real password — timing equaliser only. */
const DUMMY_PASSWORD_HASH =
  `scrypt$v1$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${"00".repeat(16)}$${"00".repeat(SCRYPT_KEYLEN)}`;

export async function authenticateAccount(
  email: string,
  password: string,
): Promise<HostAccount | null> {
  const found = await getAccountByEmail(email);
  if (!found) {
    // Hard-A timing: unknown email pays the same scrypt cost as a wrong password, so response time cannot enumerate accounts
    // (the generic 401 already hides it in the body).
    await verifyPassword(password, DUMMY_PASSWORD_HASH);
    return null;
  }
  if (!(await verifyPassword(password, found.passwordHash))) return null;
  return { id: found.id, email: found.email, createdAt: found.createdAt };
}

/**
 * Mint a fresh reset code for a signed-in account (the old code
 * stops working). Returns the raw code ONCE.
 */
export async function provisionResetCode(accountId: string): Promise<string> {
  const code = newResetCode();
  await (await getDb())
    .prepare(`UPDATE host_accounts SET reset_code_hash = ? WHERE id = ?`)
    .run(hashResetCode(code), accountId);
  return code;
}

/**
 * Reset a password with the no-email bridge code. On success the
 * code is cleared (single-use) and EVERY session is revoked — a
 * stolen code cannot keep a stolen session alive. Returns false
 * when the email is unknown or the code is wrong (same answer, so
 * the route cannot be used to enumerate accounts).
 */
export async function resetPasswordWithCode(
  email: string,
  code: string,
  newPassword: string,
): Promise<boolean> {
  if (newPassword.length < 12) return false;
  const found = await getAccountByEmail(email);
  if (!found || !verifyResetCode(code, found.resetCodeHash)) return false;
  const passwordHash = await hashPassword(newPassword);
  // Single-use under concurrency: the UPDATE is conditional on the exact reset_code_hash we verified. Two concurrent resets with
  // the same code both pass the read above, but only one's UPDATE matches (the winner NULLs the hash); the loser changes 0 rows,
  // must NOT overwrite the winner's password, and must NOT revoke sessions (a session the winner creates afterwards stays alive).
  let won = false;
  await withTransaction(async (tx) => {
    const res = await tx
      .prepare(
        `UPDATE host_accounts SET password_hash = ?, reset_code_hash = NULL
         WHERE id = ? AND reset_code_hash = ?`,
      )
      .run(passwordHash, found.id, found.resetCodeHash);
    if (res.changes !== 1) return;
    won = true;
    await tx.prepare(`DELETE FROM host_sessions WHERE account_id = ?`).run(found.id);
  });
  return won;
}

/* ------------------------------------------------------------------ */
/* Sessions                                                            */
/* ------------------------------------------------------------------ */

export interface HostSession {
  id: string;
  accountId: string;
  expiresAt: string;
  createdAt: string;
  lastSeenAt: string;
  deviceLabel: string | null;
}

/** Public session shape for the "my sessions" list — no hashes. */
export function publicSession(
  s: HostSession,
  currentSessionId?: string,
): HostSession & { current: boolean } {
  return { ...s, current: s.id === currentSessionId };
}

function mapSession(r: Record<string, unknown>): HostSession {
  return {
    id: r.id as string,
    accountId: r.account_id as string,
    expiresAt: r.expires_at as string,
    createdAt: r.created_at as string,
    lastSeenAt: r.last_seen_at as string,
    deviceLabel: (r.device_label as string | null) ?? null,
  };
}

/**
 * Create a session (login / register). Returns the RAW token and
 * CSRF token — the caller must set them as cookies now; only their
 * hashes are stored. deviceLabel is client-supplied free text,
 * cleaned + capped here (never trust the client).
 */
export async function createSession(
  accountId: string,
  deviceLabel?: string | null,
): Promise<{ token: string; csrfToken: string; session: HostSession }> {
  const token = newToken();
  const csrfToken = newToken();
  const now = new Date();
  const session: HostSession = {
    id: newId(),
    accountId,
    expiresAt: new Date(now.getTime() + SESSION_TTL_MS).toISOString(),
    createdAt: now.toISOString(),
    lastSeenAt: now.toISOString(),
    deviceLabel: deviceLabel ? sanitizeText(deviceLabel, 120) || null : null,
  };
  await (await getDb())
    .prepare(
      `INSERT INTO host_sessions (id, account_id, token_hash, csrf_hash, expires_at, created_at, last_seen_at, device_label) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      session.id,
      accountId,
      sha256Hex(token),
      sha256Hex(csrfToken),
      session.expiresAt,
      session.createdAt,
      session.lastSeenAt,
      session.deviceLabel,
    );
  return { token, csrfToken, session };
}

/**
 * Verify a raw session token. Returns the account + session, or
 * null when the token is unknown, revoked or expired. Sliding
 * expiry: while fewer than 7 days remain, the expiry is pushed back
 * to a full 30 days (and last_seen_at with it) — one write per
 * session per 23 days at most, never on every request.
 */
export async function verifySessionToken(
  token: string | null | undefined,
): Promise<{ account: HostAccount; session: HostSession } | null> {
  if (!token || typeof token !== "string") return null;
  const found = row<Record<string, unknown>>(
    await (await getDb())
      .prepare(`SELECT * FROM host_sessions WHERE token_hash = ?`)
      .get(sha256Hex(token)),
  );
  if (!found) return null;
  const session = mapSession(found);
  const expiresMs = new Date(session.expiresAt).getTime();
  // Hard-A fail-closed: an unparseable expiry is expired, never immortal (NaN comparisons are all false).
  if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) {
    // Expired sessions are dead weight — delete the row so the table does not grow with corpses.
    await (await getDb()).prepare(`DELETE FROM host_sessions WHERE id = ?`).run(session.id);
    return null;
  }
  const account = await getAccountById(session.accountId);
  if (!account) return null;
  if (expiresMs - Date.now() < SLIDING_REMAINING_MS) {
    const extended = new Date(Date.now() + SESSION_TTL_MS).toISOString();
    await (await getDb())
      .prepare(`UPDATE host_sessions SET expires_at = ?, last_seen_at = ? WHERE id = ?`)
      .run(extended, nowIso(), session.id);
    session.expiresAt = extended;
    session.lastSeenAt = nowIso();
  }
  return { account, session };
}

/** Verify the CSRF token a cookie-auth mutation must carry. */
export async function verifyCsrfToken(
  sessionId: string,
  csrfToken: string | null | undefined,
): Promise<boolean> {
  if (!csrfToken || typeof csrfToken !== "string") return false;
  const found = row<{ csrf_hash: string }>(
    await (await getDb())
      .prepare(`SELECT csrf_hash FROM host_sessions WHERE id = ?`)
      .get(sessionId),
  );
  if (!found) return false;
  return hashesEqual(sha256Hex(csrfToken), found.csrf_hash);
}

/** The session row for a raw token, without touching expiry. */
export async function getSessionByToken(
  token: string | null | undefined,
): Promise<HostSession | null> {
  if (!token || typeof token !== "string") return null;
  const found = row<Record<string, unknown>>(
    await (await getDb())
      .prepare(`SELECT * FROM host_sessions WHERE token_hash = ?`)
      .get(sha256Hex(token)),
  );
  return found ? mapSession(found) : null;
}

/**
 * The account id behind a request's session cookie, or null. LIGHT:
 * one indexed SELECT, no writes, no sliding extension — this is the
 * rate-limit keying path (api.ts), which runs before any auth
 * decision and must stay cheap. An expired session reads as null
 * (the full verify path deletes it; this path only keys a bucket).
 */
export async function accountIdFromCookie(req: {
  cookies: { get(name: string): { value: string } | undefined };
}): Promise<string | null> {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const session = await getSessionByToken(token);
    if (!session) return null;
    const expiresMs = new Date(session.expiresAt).getTime();
    if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) return null;
    return session.accountId;
  } catch {
    return null;
  }
}

/** All sessions for an account, newest first. */
export async function listSessions(accountId: string): Promise<HostSession[]> {
  return rows<Record<string, unknown>>(
    await (await getDb())
      .prepare(
        `SELECT * FROM host_sessions WHERE account_id = ? ORDER BY created_at DESC`,
      )
      .all(accountId),
  ).map(mapSession);
}

/** Revoke one session (only when it belongs to this account). */
export async function revokeSession(sessionId: string, accountId: string): Promise<boolean> {
  const res = await (await getDb())
    .prepare(`DELETE FROM host_sessions WHERE id = ? AND account_id = ?`)
    .run(sessionId, accountId);
  return res.changes > 0;
}

/** Revoke every session for an account (password reset / "sign out everywhere"). */
export async function revokeAllSessions(accountId: string): Promise<void> {
  await (await getDb())
    .prepare(`DELETE FROM host_sessions WHERE account_id = ?`)
    .run(accountId);
}

/* ------------------------------------------------------------------ */
/* Claiming + ownership                                                */
/* ------------------------------------------------------------------ */

export async function getEventOwnerAccountId(eventId: string): Promise<string | null> {
  const found = row<{ owner_account_id: string | null }>(
    await (await getDb())
      .prepare(`SELECT owner_account_id FROM events WHERE id = ?`)
      .get(eventId),
  );
  return found?.owner_account_id ?? null;
}

/** Events an account owns, newest first (id + name + date only). */
export async function listOwnedEvents(
  accountId: string,
): Promise<Array<{ id: string; name: string; date: string }>> {
  return rows<{ id: string; name: string; date: string }>(
    await (await getDb())
      .prepare(
        `SELECT id, name, date FROM events WHERE owner_account_id = ? ORDER BY created_at DESC`,
      )
      .all(accountId),
  );
}

export type ClaimResult =
  | { outcome: "claimed" }
  | { outcome: "already_mine" }
  | { outcome: "owned_by_other" }
  | { outcome: "no_event" };

/**
 * Claim an event into an account. The caller must already have
 * proved the secret link or recovery code (the claim route enforces
 * that); this is the atomic write. The conditional UPDATE is the
 * race guard: two accounts claiming the same unowned event at once
 * cannot both win — exactly one UPDATE matches `owner IS NULL`.
 * Claiming never touches the secret hash, recovery hash or deputy.
 */
export async function claimEvent(eventId: string, accountId: string): Promise<ClaimResult> {
  // Slice 6 (account-based entry): CAS + template adoption + audit are ONE transaction — a claimed event with no audit row (or an
  // audit row for a claim that rolled back) must be impossible. recordAudit rides the AsyncLocalStorage-bound tx adapter.
  const run = async (db: Awaited<ReturnType<typeof getDb>>): Promise<ClaimResult> => {
  const changed = (
    await db
      .prepare(
        `UPDATE events SET owner_account_id = ? WHERE id = ? AND owner_account_id IS NULL`,
      )
      .run(accountId, eventId)
  ).changes;
  if (changed > 0) {
    // Step 3 (integration round, C#1): claiming adopts the templates the host saved from this event through the secret link. Those
    // rows are owner-NULL, so /home — listTemplates(accountId, null) — never showed them. Only NULL-owner rows of THIS event are
    // re-keyed; rows another account owns, and rows of other events, are never touched.
    await db
      .prepare(
        `UPDATE event_templates SET owner_account_id = ? WHERE source_event_id = ? AND owner_account_id IS NULL`,
      )
      .run(accountId, eventId);
    await recordAudit(eventId, "event_claimed", "host", `Claimed by account ${accountId}`);
    if (accountAuthorityEnabled()) {
      // Claim-then-retire (slice 6): the legacy secret proved ownership once; from here the account + team roles are the
      // only organizer authority. Nulling the hashes kills the secret link, recovery code, deputy secret and every
      // host-access cookie (MAC key gone) in this same transaction.
      await db.prepare(
        `UPDATE events SET host_secret_hash = NULL, recovery_hash = NULL,
                deputy_name = NULL, deputy_secret_hash = NULL
          WHERE id = ? AND owner_account_id = ?`,
      ).run(eventId, accountId);
      await recordAudit(eventId, "host_secret_retired", "host",
        "Legacy host secret retired at claim (account authority)");
    }
    return { outcome: "claimed" };
  }
  const owner = await getEventOwnerAccountId(eventId);
  if (owner === null) {
    // No row matched AND no owner: the event does not exist (an existing unowned event would have matched the UPDATE).
    const exists = row<{ id: string }>(
      await db.prepare(`SELECT id FROM events WHERE id = ?`).get(eventId),
    );
    return exists ? { outcome: "owned_by_other" } : { outcome: "no_event" };
  }
  if (owner === accountId && accountAuthorityEnabled()) {
    // Claimed before the flag flipped: the owner's next claim tap retires the legacy secret (idempotent — only when a hash
    // still exists, so the audit row is written once).
    const res = await db.prepare(
      `UPDATE events SET host_secret_hash = NULL, recovery_hash = NULL,
              deputy_name = NULL, deputy_secret_hash = NULL
        WHERE id = ? AND owner_account_id = ?
          AND (host_secret_hash IS NOT NULL OR recovery_hash IS NOT NULL
               OR deputy_secret_hash IS NOT NULL)`,
    ).run(eventId, accountId);
    if (res.changes === 1) {
      await recordAudit(eventId, "host_secret_retired", "host",
        "Legacy host secret retired at claim (account authority)");
    }
  }
  return owner === accountId ? { outcome: "already_mine" } : { outcome: "owned_by_other" };
  };
  // Inside creation's transaction the ambient tx IS the atomicity; standalone, open our own. Never nest (refused by design).
  return hasAmbientTransaction() ? run(await getDb()) : withTransaction(run);
}

/* ------------------------------------------------------------------ */
/* Cookies (set / clear on the response)                               */
/* ------------------------------------------------------------------ */

const COOKIE_BASE = {
  path: "/",
  sameSite: "lax" as const,
  secure: isProduction,
  maxAge: SESSION_TTL_MS / 1000,
};

/** Set both cookies after login / register (session + CSRF pair). */
export function setAuthCookies(res: NextResponse, token: string, csrfToken: string): void {
  res.cookies.set(SESSION_COOKIE, token, { ...COOKIE_BASE, httpOnly: true });
  res.cookies.set(CSRF_COOKIE, csrfToken, { ...COOKIE_BASE, httpOnly: false });
}

/** Clear both cookies on logout (and when the current session is revoked). */
export function clearAuthCookies(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE, "", { ...COOKIE_BASE, httpOnly: true, maxAge: 0 });
  res.cookies.set(CSRF_COOKIE, "", { ...COOKIE_BASE, httpOnly: false, maxAge: 0 });
}
