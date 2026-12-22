/**
 * Storage quota guard (lifecycle slice L5).
 *
 * Photos live IN the database as data URLs (photo-storage.ts), so
 * unbounded photo writes are unbounded database growth on a free
 * tier (Neon 1 GB). Per-upload caps already exist (venue 2 MB,
 * hall 400 k chars, wedding photo ~180 KB × 7, logo capped), but
 * nothing bounded the SUM: one account could mint events/halls
 * forever and fill the shared database for everyone.
 *
 * This module is the sum guard, host surfaces only:
 * - PER-EVENT cap: one event's venue photo + wedding film.
 * - PER-ACCOUNT cap: every stored photo byte the account owns —
 *   venue photos of its events (distinct venues), hall photos
 *   (distinct hashes), wedding films, organizer logo. The same
 *   four sources the operator overview totals, so the guard and
 *   the overview can never disagree about what counts.
 * - OPERATOR ALERT thresholds on the platform total, surfaced in
 *   the operator overview (aggregate only, no account ids).
 *
 * Laws:
 * - Guests and the door NEVER see this: enforcement happens only
 *   on host photo writes; reads are untouched, existing photos
 *   keep serving exactly as before.
 * - Replacing a photo credits the bytes it replaces, and a host
 *   already over a cap may always shrink (projected <= used is
 *   allowed) — the guard refuses growth past the cap, never
 *   traps a host with what they already have.
 * - Unowned legacy events (host-secret era) have no account to
 *   charge: the per-event cap still bounds them; the account cap
 *   applies from the moment an account owns the event.
 * - Caps are env-tunable without a deploy (positive integer
 *   bytes); defaults are sized so a legitimate flagship event
 *   (2 MB venue photo ≈ 2.8 MB data URL + 7 wedding photos ≈
 *   1.7 MB + hall photo) fits the per-event cap with headroom,
 *   and a busy organizer fits the account cap across ~10 such
 *   events. These are safety rails, not a plan tier (founding amounts
 *   approved 2026-12-21 gate no feature), and no copy names an
 *   upgrade.
 *
 * Bytes are stored-text length (data URLs are ASCII, so chars ==
 * bytes), the same measure as operator-overview storage. Object
 * photos (`r2:<key>#<10-digit bytes>`, maturity slice C) charge
 * their real object bytes via the suffix — the account/event caps
 * bound total photo storage wherever it lives. A bare legacy ref
 * charges the 2 MiB upload cap so sums never undercount. (The
 * operator overview's Neon-total alert stays data:-only by
 * design: r2 bytes do not consume the database budget; that file
 * is the metrics slice's — see report coordination note.)
 */
import { getDb, row } from "./db";

const MIB = 1024 * 1024;

export const DEFAULT_ACCOUNT_PHOTO_CAP_BYTES = 25 * MIB;
export const DEFAULT_EVENT_PHOTO_CAP_BYTES = 6 * MIB;
/** Platform-total alert lines against the 1 GB free database:
 *  warn at ~70% (time to act), critical at ~90%. */
export const DEFAULT_STORAGE_ALERT_BYTES = 700 * MIB;
export const DEFAULT_STORAGE_CRITICAL_BYTES = 900 * MIB;

function envBytes(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

export function accountPhotoCapBytes(): number {
  return envBytes("STORAGE_QUOTA_ACCOUNT_BYTES", DEFAULT_ACCOUNT_PHOTO_CAP_BYTES);
}
export function eventPhotoCapBytes(): number {
  return envBytes("STORAGE_QUOTA_EVENT_BYTES", DEFAULT_EVENT_PHOTO_CAP_BYTES);
}
export function storageAlertBytes(): number {
  return envBytes("STORAGE_ALERT_BYTES", DEFAULT_STORAGE_ALERT_BYTES);
}
export function storageCriticalBytes(): number {
  return envBytes("STORAGE_CRITICAL_BYTES", DEFAULT_STORAGE_CRITICAL_BYTES);
}

export type StorageAlert = "ok" | "warn" | "critical";

/** Pure alert verdict for a platform total. */
export function evaluateStorageAlert(totalBytes: number): StorageAlert {
  if (totalBytes >= storageCriticalBytes()) return "critical";
  if (totalBytes >= storageAlertBytes()) return "warn";
  return "ok";
}

export interface QuotaVerdict {
  ok: boolean;
  /** Which cap refused; null when ok. */
  scope: "account" | "event" | null;
  usedBytes: number;
  capBytes: number;
  projectedBytes: number;
}

/**
 * Pure cap decision. Allowed when the projection fits the cap,
 * or when it does not grow past what is already stored (a host
 * over the cap can always replace with something smaller).
 */
export function evaluateQuota(input: {
  usedBytes: number;
  incomingBytes: number;
  replacingBytes?: number;
  capBytes: number;
}): { ok: boolean; projectedBytes: number } {
  const projectedBytes =
    input.usedBytes - (input.replacingBytes ?? 0) + input.incomingBytes;
  return {
    ok: projectedBytes <= input.capBytes || projectedBytes <= input.usedBytes,
    projectedBytes,
  };
}


/** SQL: quota bytes of one venues.photo value (alias-qualified).
 *  substr/LENGTH/CAST are the portable subset (SQLite + Postgres);
 *  instr/printf are banned by db-sql-translate. Only our upload
 *  path writes photo values, and parsePhotoObjectRef validates
 *  the same shape in TS. */
function venuePhotoBytesSql(col: string): string {
  return `CASE
    WHEN ${col} LIKE 'data:%' THEN LENGTH(${col})
    WHEN ${col} LIKE 'r2:%' AND substr(${col}, LENGTH(${col}) - 10, 1) = '#'
      THEN CAST(substr(${col}, LENGTH(${col}) - 9, 10) AS INTEGER)
    WHEN ${col} LIKE 'r2:%' THEN ${2 * 1024 * 1024}
    ELSE 0 END`;
}

type NumRow = Record<string, number | string | null>;
function num(r: NumRow | undefined, key: string): number {
  const v = r?.[key];
  return typeof v === "number" ? v : Number(v ?? 0) || 0;
}

/** Every stored photo byte one account owns (four sources). */
export async function accountPhotoBytes(accountId: string): Promise<number> {
  const db = await getDb();
  const r = row<NumRow>(
    await db
      .prepare(
        `SELECT
          (SELECT COALESCE(SUM(${venuePhotoBytesSql("v.photo")}),0) FROM venues v
             WHERE v.id IN
               (SELECT DISTINCT venue_id FROM events
                 WHERE owner_account_id = ?)) AS venue_b,
          (SELECT COALESCE(SUM(LENGTH(p.data_url)),0) FROM hall_photos p
             WHERE p.hash IN
               (SELECT DISTINCT photo_hash FROM halls
                 WHERE owner_account_id = ? AND photo_hash IS NOT NULL)) AS hall_b,
          (SELECT COALESCE(SUM(LENGTH(f.film_json)),0) FROM event_wedding_film f
             WHERE f.event_id IN
               (SELECT id FROM events WHERE owner_account_id = ?)) AS film_b,
          (SELECT COALESCE(SUM(LENGTH(logo)),0) FROM organizer_profiles
             WHERE account_id = ? AND logo IS NOT NULL) AS logo_b`,
      )
      .get(accountId, accountId, accountId, accountId),
  );
  return num(r, "venue_b") + num(r, "hall_b") + num(r, "film_b") + num(r, "logo_b");
}

/** One event's stored photo bytes: its venue photo + wedding film.
 *  A venue shared by several events counts in full for each —
 *  conservative, and copy-on-write means a host's own photo is
 *  never actually shared. */
export async function eventPhotoBytes(eventId: string): Promise<number> {
  const db = await getDb();
  const r = row<NumRow>(
    await db
      .prepare(
        `SELECT
          (SELECT COALESCE(SUM(${venuePhotoBytesSql("v.photo")}),0) FROM venues v
             JOIN events e ON e.venue_id = v.id
             WHERE e.id = ?) AS venue_b,
          (SELECT COALESCE(SUM(LENGTH(film_json)),0) FROM event_wedding_film
             WHERE event_id = ?) AS film_b`,
      )
      .get(eventId, eventId),
  );
  return num(r, "venue_b") + num(r, "film_b");
}

/**
 * The guard every host photo write calls BEFORE storing.
 * `replacingBytes` is the stored length the write overwrites
 * (0 for a fresh photo). Event scope is checked first (the
 * nearer, more actionable refusal), then account scope.
 */
export async function checkPhotoQuota(input: {
  accountId?: string | null;
  eventId?: string | null;
  incomingBytes: number;
  replacingBytes?: number;
}): Promise<QuotaVerdict> {
  const replacingBytes = input.replacingBytes ?? 0;
  if (input.eventId) {
    const usedBytes = await eventPhotoBytes(input.eventId);
    const capBytes = eventPhotoCapBytes();
    const { ok, projectedBytes } = evaluateQuota({
      usedBytes, incomingBytes: input.incomingBytes, replacingBytes, capBytes,
    });
    if (!ok) return { ok, scope: "event", usedBytes, capBytes, projectedBytes };
  }
  if (input.accountId) {
    const usedBytes = await accountPhotoBytes(input.accountId);
    const capBytes = accountPhotoCapBytes();
    const { ok, projectedBytes } = evaluateQuota({
      usedBytes, incomingBytes: input.incomingBytes, replacingBytes, capBytes,
    });
    if (!ok) return { ok, scope: "account", usedBytes, capBytes, projectedBytes };
    return { ok: true, scope: null, usedBytes, capBytes, projectedBytes };
  }
  return {
    ok: true, scope: null, usedBytes: 0,
    capBytes: eventPhotoCapBytes(), projectedBytes: input.incomingBytes,
  };
}

export interface StorageQuotaOverview {
  accountCapBytes: number;
  eventCapBytes: number;
  alertThresholdBytes: number;
  criticalThresholdBytes: number;
  /** Accounts whose stored photo bytes exceed the account cap
   *  (count only — the overview privacy contract holds). */
  accountsOverCap: number;
  /** Largest single account's photo bytes (a number, never an id). */
  largestAccountBytes: number;
}

/** Aggregate quota posture for the operator overview. */
export async function storageQuotaOverview(): Promise<StorageQuotaOverview> {
  const db = await getDb();
  const cap = accountPhotoCapBytes();
  const r = row<NumRow>(
    await db
      .prepare(
        `WITH per_account AS (
           SELECT account_id, SUM(bytes) AS bytes FROM (
             SELECT ev.owner_account_id AS account_id,
                    ${venuePhotoBytesSql("v.photo")} AS bytes
               FROM (SELECT DISTINCT owner_account_id, venue_id FROM events
                      WHERE owner_account_id IS NOT NULL) ev
               JOIN venues v ON v.id = ev.venue_id
               WHERE v.photo IS NOT NULL
             UNION ALL
             SELECT hh.owner_account_id, LENGTH(p.data_url)
               FROM (SELECT DISTINCT owner_account_id, photo_hash FROM halls
                      WHERE photo_hash IS NOT NULL) hh
               JOIN hall_photos p ON p.hash = hh.photo_hash
             UNION ALL
             SELECT e.owner_account_id, LENGTH(f.film_json)
               FROM event_wedding_film f
               JOIN events e ON e.id = f.event_id
               WHERE e.owner_account_id IS NOT NULL
             UNION ALL
             SELECT account_id, LENGTH(logo) FROM organizer_profiles
               WHERE logo IS NOT NULL
           ) GROUP BY account_id
         )
         SELECT
           COALESCE(SUM(CASE WHEN bytes > ? THEN 1 ELSE 0 END),0) AS over_cap,
           COALESCE(MAX(bytes),0) AS largest
         FROM per_account`,
      )
      .get(cap),
  );
  return {
    accountCapBytes: cap,
    eventCapBytes: eventPhotoCapBytes(),
    alertThresholdBytes: storageAlertBytes(),
    criticalThresholdBytes: storageCriticalBytes(),
    accountsOverCap: num(r, "over_cap"),
    largestAccountBytes: num(r, "largest"),
  };
}
