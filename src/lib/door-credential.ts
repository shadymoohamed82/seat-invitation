/**
 * Door credential (close-round security A) — the door team's own
 * credential, independent of everything a guest holds.
 *
 * ROOT CAUSE this closes: door APIs gated on the optional door PIN
 * only (`if (event.doorPin && !matches) refuse`). An event with no
 * PIN therefore accepted anyone who knew the event id — and the
 * event id travels in public/general guest links, so a public-link
 * guest could list every guest, manual-check-in, record walk-ins,
 * sync an outbox and read still-outside. The event id is an
 * identifier, never a credential.
 *
 * Model (same capability pattern as the host secret, narrower scope):
 * - 256-bit random credential per event, SHA-256 hash at rest only,
 *   raw value shown to the host ONCE when created/rotated.
 * - Mandatory on ALL door APIs for real events (guests, manual,
 *   walkin, sync, still-outside, event-scoped picker), PIN or no
 *   PIN. When a PIN is set it is an ADDITIONAL factor.
 * - Travels in the `x-door-credential` header (never a query param —
 *   URLs land in logs), or in the sync/manual/walkin body so the
 *   offline outbox can carry it with the queued entry. The host's
 *   door link carries it in the URL FRAGMENT (#door=…), which
 *   browsers never send to a server; the door page stores it in
 *   sessionStorage and strips the fragment.
 * - Host-only rotate/revoke (POST/DELETE
 *   /api/events/[id]/door-credential): rotation kills the old link
 *   immediately; revoke leaves the door fail-closed until a new
 *   link is created. Both audited, value never logged.
 * - QR guest entry stays separate: POST /api/checkin by entry code
 *   is the guest's own credential and does not need this one.
 * - Demo exception, deliberate and named: the demo is the public
 *   explore front door with sample data only (DF-87 deferred), so
 *   its door stays credential-less exactly as its dashboard is open.
 */
import crypto from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { getDb, row } from "./db";
import { newToken } from "./tokens";
import { recordAudit } from "./audit";
import { isDemoEvent } from "./host-auth";
import { enforceRateLimit, ERROR_CODES, errorResponse } from "./api";

export const DOOR_CREDENTIAL_HEADER = "x-door-credential";

function hashCredential(credential: string): string {
  return crypto.createHash("sha256").update(credential, "utf8").digest("hex");
}

async function storedHash(eventId: string): Promise<string | null> {
  const found = row<{ door_credential_hash: string | null }>(
    await (await getDb())
      .prepare(`SELECT door_credential_hash FROM events WHERE id = ?`)
      .get(eventId),
  );
  return found?.door_credential_hash ?? null;
}

export async function hasDoorCredential(eventId: string): Promise<boolean> {
  return (await storedHash(eventId)) !== null;
}

/** Constant-time check. No credential issued = nothing verifies. */
export async function verifyDoorCredential(
  eventId: string,
  candidate: string | null | undefined,
): Promise<boolean> {
  if (!candidate || typeof candidate !== "string") return false;
  const stored = await storedHash(eventId);
  if (!stored) return false;
  const a = Buffer.from(hashCredential(candidate), "hex");
  const b = Buffer.from(stored, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Create or rotate the credential. CAS on the hash just read
 * (rows=1 or retry against the new state, bounded): two concurrent
 * rotations cannot both return a credential where one silently
 * does not work — the loser retries and its returned value is the
 * one stored, or it returns null after bounded contention.
 * Returns the raw credential ONCE, or null for a missing event.
 */
export async function rotateDoorCredential(eventId: string): Promise<string | null> {
  const db = await getDb();
  for (let attempt = 0; attempt < 5; attempt++) {
    const current = row<{ door_credential_hash: string | null }>(
      await db.prepare(`SELECT door_credential_hash FROM events WHERE id = ?`).get(eventId),
    );
    if (!current) return null;
    const credential = newToken();
    const old = current.door_credential_hash;
    const result = old === null
      ? await db.prepare(
          `UPDATE events SET door_credential_hash = ? WHERE id = ? AND door_credential_hash IS NULL`,
        ).run(hashCredential(credential), eventId)
      : await db.prepare(
          `UPDATE events SET door_credential_hash = ? WHERE id = ? AND door_credential_hash = ?`,
        ).run(hashCredential(credential), eventId, old);
    if (result.changes === 1) {
      await recordAudit(eventId, "door_credential_rotated", "host");
      return credential;
    }
    // Lost the race: re-read and retry so the returned value is real.
  }
  return null;
}

/** Revoke: door fail-closed until the host creates a new link. */
export async function revokeDoorCredential(eventId: string): Promise<boolean> {
  const result = await (await getDb())
    .prepare(
      `UPDATE events SET door_credential_hash = NULL WHERE id = ? AND door_credential_hash IS NOT NULL`,
    )
    .run(eventId);
  if (result.changes === 1) {
    await recordAudit(eventId, "door_credential_revoked", "host");
    return true;
  }
  return false;
}

/** The host's door link: credential in the fragment, never the query. */
export function doorLink(origin: string, eventId: string, credential: string): string {
  return `${origin.replace(/\/$/, "")}/door?event=${encodeURIComponent(eventId)}#door=${credential}`;
}

/**
 * Gate for door routes. Returns a refusal response, or null when the
 * caller may proceed. Header first, body value second (offline
 * outbox). Failures spend the shared fail-closed door budget so
 * credential guessing shares one bucket with PIN guessing; a valid
 * credential never spends it, so door polling is unaffected.
 */
export async function requireDoorCredential(
  req: NextRequest,
  eventId: string,
  bodyCredential?: string,
): Promise<NextResponse | null> {
  if (isDemoEvent(eventId)) return null;
  // Header or body: a multi-event sync batch carries per-entry body
  // credentials while the header names one event — either matching
  // this event opens it.
  const candidates = [req.headers.get(DOOR_CREDENTIAL_HEADER), bodyCredential];
  for (const candidate of candidates) {
    if (candidate && (await verifyDoorCredential(eventId, candidate))) return null;
  }
  const limited = await enforceRateLimit(req, "doorPin", `door-cred:${eventId}`);
  if (limited) return limited;
  return errorResponse(
    ERROR_CODES.DOOR_CREDENTIAL_REQUIRED.message, 403, "DOOR_CREDENTIAL_REQUIRED",
  );
}

/**
 * Two-tier check-in rate limit, by trust class (perf slice
 * 2026-12-19; X5 shape preserved). Parse-first routes call this
 * once the event scope is known:
 * - credential verifies FOR THIS EVENT -> door tiers
 *   (`checkinDoorGlobal` 600/min global, `checkinDoor` 300/min
 *   per event): a multi-lane large-event door behind one NAT.
 * - absent / wrong / another event's credential -> the anonymous
 *   tiers exactly as before (`checkinGlobal` 120, `checkin` 60):
 *   entry-code guessing (~29.7-bit codes) stays throttled, and an
 *   invalid credential is indistinguishable from none — no oracle,
 *   no extra budget spent on the guest-QR path.
 * Verification is one primary-key lookup + SHA-256 compare, the
 * same cost class as the rate-limit upsert it precedes; an
 * over-long candidate is ignored without a lookup. The demo has
 * no credential issued, so it stays on the anonymous tiers
 * (DF-87 untouched). Fail-closed presets throughout.
 */
export async function enforceCheckinRateLimit(
  req: NextRequest,
  eventId: string | undefined,
  bodyCredential?: string,
): Promise<NextResponse | null> {
  const candidate = req.headers.get(DOOR_CREDENTIAL_HEADER) ?? bodyCredential;
  const verified = Boolean(
    eventId && candidate && candidate.length <= 200 &&
    (await verifyDoorCredential(eventId, candidate)),
  );
  const limited = await enforceRateLimit(
    req, verified ? "checkinDoorGlobal" : "checkinGlobal", "checkin",
  );
  if (limited) return limited;
  if (eventId) {
    return enforceRateLimit(
      req, verified ? "checkinDoor" : "checkin", `event:${eventId}`,
    );
  }
  return null;
}

/**
 * Two-tier door-read rate limit (Recovery Phase 4 card D), the read
 * twin of enforceCheckinRateLimit: a credential that verifies FOR
 * THIS EVENT earns the `doorRead` tier (300/min — a multi-lane door
 * polling still-outside every 3 s behind one venue NAT); absent /
 * wrong / another event's credential stays on the anonymous `read`
 * tier (120/min) exactly as before, and requireDoorCredential below
 * still refuses it outright. A headerless request spends no DB
 * lookup; an over-long candidate is ignored without one. The demo
 * has no credential issued, so it stays on the anonymous tier
 * (DF-87 untouched). PIN guessing is unaffected: failed PINs still
 * spend the fail-closed doorPin budget in the routes.
 */
export async function enforceDoorReadRateLimit(
  req: NextRequest,
  eventId: string,
  scope: string,
): Promise<NextResponse | null> {
  const candidate = req.headers.get(DOOR_CREDENTIAL_HEADER);
  const verified = Boolean(
    candidate && candidate.length <= 200 &&
    (await verifyDoorCredential(eventId, candidate)),
  );
  return enforceRateLimit(req, verified ? "doorRead" : "read", scope);
}
