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
 * Legacy events (created before v1.2) have no hash. They are NOT locked
 * out silently: the host gate offers a one-time "Create a host link"
 * step that provisions one. On a hosted deployment that step must be
 * restricted (accounts); on this local demo the database file itself is
 * the same trust boundary, so provisioning from the gate is acceptable
 * and is documented as such.
 */
import crypto from "node:crypto";
import { getDb, row, withTransaction } from "./db";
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
 * who never got a host link — the seed discards the demo's secret —
 * must still be able to open the demo dashboard, guests and settings.
 */
export function isDemoEvent(eventId: string): boolean {
  return eventId === DEMO_EVENT_ID;
}

export function hashSecret(secret: string): string {
  return crypto.createHash("sha256").update(secret, "utf8").digest("hex");
}

/** The stored hash for an event, or null when it has no host link yet. */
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
  const db = await getDb();
  const event = row<{ id: string }>(
    await db.prepare(`SELECT id FROM events WHERE id = ?`).get(eventId),
  );
  if (!event) return null;
  if (await getHostSecretHash(eventId)) return null;
  const secret = newToken();
  await db.prepare(`UPDATE events SET host_secret_hash = ? WHERE id = ?`).run(
    hashSecret(secret),
    eventId,
  );
  return secret;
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
  if (await getHostSecretHash(eventId) && !await verifyHostSecret(eventId, currentSecret)) {
    return null;
  }
  const secret = newToken();
  await withTransaction(async (tx) => {
    await tx.prepare(`UPDATE events SET host_secret_hash = ? WHERE id = ?`).run(
      hashSecret(secret),
      eventId,
    );
  });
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
export async function regenerateHostSecretAsOwner(eventId: string): Promise<string> {
  const secret = newToken();
  await withTransaction(async (tx) => {
    await tx.prepare(`UPDATE events SET host_secret_hash = ? WHERE id = ?`).run(
      hashSecret(secret),
      eventId,
    );
  });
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
  const secret = newToken();
  await withTransaction(async (tx) => {
    await tx.prepare(`UPDATE events SET host_secret_hash = ? WHERE id = ?`).run(
      hashSecret(secret),
      DEMO_EVENT_ID,
    );
  });
  return secret;
}

/** Constant-time check of a candidate secret against the stored hash. */
export async function verifyHostSecret(
  eventId: string,
  candidate: string | null | undefined,
): Promise<boolean> {
  if (!candidate || typeof candidate !== "string") return false;
  const stored = await getHostSecretHash(eventId);
  if (!stored) return false;
  const candidateHash = hashSecret(candidate);
  const a = Buffer.from(candidateHash, "hex");
  const b = Buffer.from(stored, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/** The host link for an event: dashboard URL carrying the secret. */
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
