/**
 * Host access — a SECRET LINK, step one of host authentication (v1.2).
 *
 * WHY A SECRET LINK, AND WHY IT LOOKS LIKE THIS (researched):
 * The product needs host-only pages (dashboard, guests, settings) without
 * forcing every host to create an account first — accounts are the next
 * step, not this one. The researched pattern is the capability URL
 * (W3C "Good Practices for Capability URLs"; the "private link" privacy
 * pattern): one unguessable URL per resource, possession of which IS the
 * authority, revocable by the owner at any time.
 *
 * The rules that pattern demands, applied here:
 * - Entropy: the secret is 32 random bytes (256 bits) from
 *   crypto.randomBytes — far above the 128-bit minimum. Nobody can
 *   enumerate it; the secret is the only credential the host needs.
 * - Store only the HASH: the database keeps SHA-256(secret), never the
 *   secret itself — so a leaked database backup does not hand out host
 *   access. The raw secret is shown to the host exactly once (at
 *   creation, or when they regenerate it) and must be saved by them.
 * - Scope: one secret per EVENT (not per host, not global) — losing one
 *   link endangers one event, and regenerating it ends only that link.
 * - Revocable: regenerating stores a new hash; the old secret stops
 *   working immediately. Verification is a constant-time compare of the
 *   two hashes, so a wrong secret costs the same time as a right one.
 * - Honest limits (documented, not hidden): anyone who HAS the link can
 *   manage the event, and a forwarded link forwards the authority — the
 *   dashboard says so in plain language. This is step one; real
 *   accounts (per-host identity, audit log, expiry) are the next step
 *   and are tracked in REPORT.md.
 *
 * Legacy events (created before v1.2) have no hash. Provisioning one
 * is NOT unauthenticated (close-round security A): the route requires
 * proof of ownership — the owning account session or the legacy
 * recovery code (demo explore excepted). An event with neither owner
 * nor recovery code cannot be proved and stays locked until the
 * operator intervenes; knowing the event id proves nothing.
 */
import crypto from "node:crypto";
import { getDb, row } from "./db";
import { newToken } from "./tokens";
import { verifyDeputySecret } from "./host-recovery";
import { recordAudit, type AuditEntry } from "./audit";

/**
 * The hosted demo event's id — the same value as DEMO_EVENT_ID in
 * ./demo.ts (re-exported from there, so every import site keeps
 * working). It lives HERE, not in demo.ts, because demo.ts imports
 * ./events.ts which imports this file — defining it in demo.ts would
 * be a circular import.
 */
export const DEMO_EVENT_ID = "demo-meridian-labs-annual-dinner";

/**
 * True only for the hosted demo event. The demo is the product's
 * front door: every visitor may explore it as host (v2.2). A visitor
 * who never got a management link — the seed discards the demo's secret —
 * must still be able to open the demo dashboard, guests and settings.
 */
export function isDemoEvent(eventId: string): boolean {
  return eventId === DEMO_EVENT_ID;
}

export function hashSecret(secret: string): string {
  return crypto.createHash("sha256").update(secret, "utf8").digest("hex");
}

/** The stored hash for an event, or null when it has no management link yet. */
export async function getHostSecretHash(eventId: string): Promise<string | null> {
  const db = await getDb();
  const found = row<{ host_secret_hash: string | null }>(
    await db.prepare(`SELECT host_secret_hash FROM events WHERE id = ?`).get(eventId),
  );
  return found?.host_secret_hash ?? null;
}

/**
 * Create a host secret for an event that has none. Returns the raw secret
 * ONCE — the caller must show it to the host now; only the hash is stored.
 * Returns null when the event already has one (use regenerate instead).
 */
export async function provisionHostSecret(eventId: string): Promise<string | null> {
  // CAS (close-round security A): the conditional UPDATE is the
  // claim. Read-then-write let two concurrent provisions both
  // "win", returning a secret to the loser that silently did not
  // work. rows=1 is the only winner; everyone else gets null.
  const secret = newToken();
  const result = await (await getDb())
    .prepare(
      `UPDATE events SET host_secret_hash = ? WHERE id = ? AND host_secret_hash IS NULL`,
    )
    .run(hashSecret(secret), eventId);
  return result.changes === 1 ? secret : null;
}

/** Constant-time compare of a candidate against a known stored hash. */
function secretMatchesHash(stored: string, candidate: string | null | undefined): boolean {
  if (!candidate || typeof candidate !== "string") return false;
  const a = Buffer.from(hashSecret(candidate), "hex");
  const b = Buffer.from(stored, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * CAS replace of the host secret: succeeds only if the stored hash
 * is still exactly `expectedHash` (null = still unprovisioned).
 * rows=1 winner; a concurrent winner makes this return false and
 * the caller is rejected instead of handed a dead secret.
 */
async function casReplaceHostSecret(
  eventId: string,
  expectedHash: string | null,
  secret: string,
): Promise<boolean> {
  const db = await getDb();
  const result = expectedHash === null
    ? await db.prepare(
        `UPDATE events SET host_secret_hash = ? WHERE id = ? AND host_secret_hash IS NULL`,
      ).run(hashSecret(secret), eventId)
    : await db.prepare(
        `UPDATE events SET host_secret_hash = ? WHERE id = ? AND host_secret_hash = ?`,
      ).run(hashSecret(secret), eventId, expectedHash);
  return result.changes === 1;
}

/**
 * Replace the host secret. Returns the new raw secret ONCE — the old one
 * stops working the moment this returns. The caller must already hold a
 * valid secret (or the event must have none, see provisionHostSecret).
 */
export async function regenerateHostSecret(
  eventId: string,
  currentSecret: string | null,
): Promise<string | null> {
  // Verify against the hash read ONCE, then CAS on that exact hash:
  // two concurrent regenerations with the same current secret —
  // exactly one wins (rows=1), the loser is rejected (null), never
  // handed a secret that a later write already replaced.
  const stored = await getHostSecretHash(eventId);
  if (stored && !secretMatchesHash(stored, currentSecret)) return null;
  const secret = newToken();
  if (!(await casReplaceHostSecret(eventId, stored, secret))) return null;
  // v2.7: regenerating the host secret ends the old link — audited.
  await recordAudit(eventId, "host_secret_regenerated", "host");
  return secret;
}

/**
 * Regenerate the host secret for a caller whose ownership is
 * ALREADY proved (v2.11 — the owning account, via authorizeEvent).
 * No current-secret check: an account owner never held the secret
 * link, and the middleware already proved they own the event. The
 * old link dies exactly as with a normal regenerate, and it is
 * audited the same way.
 */
export async function regenerateHostSecretAsOwner(
  eventId: string,
): Promise<string | null> {
  // Same CAS as the secret-link path: a concurrent regeneration
  // (owner or secret link) wins exactly once; the loser gets null
  // and the route answers 409 instead of a dead secret.
  const stored = await getHostSecretHash(eventId);
  const secret = newToken();
  if (!(await casReplaceHostSecret(eventId, stored, secret))) return null;
  await recordAudit(eventId, "host_secret_regenerated", "host");
  return secret;
}

/**
 * Regenerate the DEMO event's host secret without a current secret.
 * Demo-only: explore mode already grants every visitor full
 * management access to the demo, so a new link grants nothing new —
 * it only puts a real secret in the visitor's tab, which is what the
 * "Reset demo" button needs (the reset endpoint answers 401 without
 * a valid secret or CRON_SECRET). Non-demo events never take this path.
 */
export async function regenerateDemoHostSecret(): Promise<string> {
  // CAS with bounded retry: concurrent demo claims each return a
  // secret that works at return time (the last writer's), never a
  // value a racing write already replaced before it was returned.
  for (let attempt = 0; attempt < 5; attempt++) {
    const stored = await getHostSecretHash(DEMO_EVENT_ID);
    const secret = newToken();
    if (await casReplaceHostSecret(DEMO_EVENT_ID, stored, secret)) return secret;
  }
  throw new Error("Could not regenerate the demo management link — try again.");
}

/** Constant-time check of a candidate secret against the stored hash. */
export async function verifyHostSecret(
  eventId: string,
  candidate: string | null | undefined,
): Promise<boolean> {
  if (!candidate || typeof candidate !== "string") return false;
  const stored = await getHostSecretHash(eventId);
  if (!stored) return false;
  return secretMatchesHash(stored, candidate);
}

/** The management link for an event: dashboard URL carrying the secret. */
export function hostLink(origin: string, eventId: string, secret: string): string {
  return `${origin.replace(/\/$/, "")}/events/${eventId}?host=${secret}`;
}

/**
 * Read the host secret from a request's `?host=` query param. Host API
 * calls carry the secret there (the same capability-link mechanism as
 * the dashboard URL) — one place, one check, everywhere.
 */
export function hostSecretFromRequest(req: {
  nextUrl: { searchParams: URLSearchParams };
}): string | null {
  return req.nextUrl.searchParams.get("host");
}

/**
 * The caller's role for an event: "host" (valid host secret, or the
 * demo in explore mode), "deputy" (valid deputy secret), or null
 * (no access). The audit trail records this role, never the secret.
 */
export async function hostRole(
  req: { nextUrl: { searchParams: URLSearchParams } },
  eventId: string,
): Promise<AuditEntry["actor"] | null> {
  if (isDemoEvent(eventId)) return "host";
  const candidate = hostSecretFromRequest(req);
  if (await verifyHostSecret(eventId, candidate)) return "host";
  if (await verifyDeputySecret(eventId, candidate)) return "deputy";
  return null;
}
export async function isHostRequest(
  req: { nextUrl: { searchParams: URLSearchParams } },
  eventId: string,
): Promise<boolean> {
  return (
    isDemoEvent(eventId) ||
    await verifyHostSecret(eventId, hostSecretFromRequest(req)) ||
    await verifyDeputySecret(eventId, hostSecretFromRequest(req))
  );
}
