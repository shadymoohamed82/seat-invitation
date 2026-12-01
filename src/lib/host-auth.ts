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

export function hashSecret(secret: string): string {
  return crypto.createHash("sha256").update(secret, "utf8").digest("hex");
}

/** The stored hash for an event, or null when it has no host link yet. */
export function getHostSecretHash(eventId: string): string | null {
  const db = getDb();
  const found = row<{ host_secret_hash: string | null }>(
    db.prepare(`SELECT host_secret_hash FROM events WHERE id = ?`).get(eventId),
  );
  return found?.host_secret_hash ?? null;
}

/**
 * Create a host secret for an event that has none. Returns the raw secret
 * ONCE — the caller must show it to the host now; only the hash is stored.
 * Returns null when the event already has one (use regenerate instead).
 */
export function provisionHostSecret(eventId: string): string | null {
  const db = getDb();
  const event = row<{ id: string }>(
    db.prepare(`SELECT id FROM events WHERE id = ?`).get(eventId),
  );
  if (!event) return null;
  if (getHostSecretHash(eventId)) return null;
  const secret = newToken();
  db.prepare(`UPDATE events SET host_secret_hash = ? WHERE id = ?`).run(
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
export function regenerateHostSecret(
  eventId: string,
  currentSecret: string | null,
): string | null {
  if (getHostSecretHash(eventId) && !verifyHostSecret(eventId, currentSecret)) {
    return null;
  }
  const secret = newToken();
  withTransaction((tx) => {
    tx.prepare(`UPDATE events SET host_secret_hash = ? WHERE id = ?`).run(
      hashSecret(secret),
      eventId,
    );
  });
  return secret;
}

/** Constant-time check of a candidate secret against the stored hash. */
export function verifyHostSecret(
  eventId: string,
  candidate: string | null | undefined,
): boolean {
  if (!candidate || typeof candidate !== "string") return false;
  const stored = getHostSecretHash(eventId);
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
 * The host gate for an API route: true when the request carries a valid
 * host secret for this event. Routes answer 403 when this is false —
 * never silently serve host data.
 */
export function isHostRequest(
  req: { nextUrl: { searchParams: URLSearchParams } },
  eventId: string,
): boolean {
  return verifyHostSecret(eventId, hostSecretFromRequest(req));
}
