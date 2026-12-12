/**
 * Live fingerprints (feature boundaries row 5, slice 5C; plan E2,
 * Group E) — extracted from the events hub (events.ts) inside the
 * feature. The public index re-exports eventVersion/requestsVersion,
 * so app routes keep importing @/features/events and the guests
 * invite-payload keeps the retained @/lib/events shim (R3) — no
 * caller surface changes, no deep imports (R2).
 *
 * eventVersion splits into collectEventFingerprint (the aggregate
 * reads, in their original order) + hashFingerprint (FNV-1a); the
 * checkin_events COUNT is the shared countDoorCheckins read
 * (shared/door-checkins.ts, dedupe D7 — also behind
 * hasDoorCheckins in settings.ts). SQL and hash verbatim.
 *
 * Server-only: imports the database — client components must never
 * import the feature index that re-exports this (1d lesson).
 */
import { getDb, row, rows } from "@/lib/db";
import { countDoorCheckins } from "@/lib/shared/door-checkins";
import { isNumbersFrozen } from "@/lib/shared/numbers-deadline";

/**
 * Cheap change fingerprint for an event, for lightweight live polling.
 *
 * BEST PRACTICE (performance budget): the dashboard and the guest map
 * used to re-download the whole hall (~50 KB: 120 seats + guests) every
 * 3 seconds. Instead, clients poll this tiny fingerprint and only
 * re-fetch the full payload when it changes. The fingerprint is an
 * aggregate of indexed COUNTs — it moves whenever anything the screens
 * show changes (guest funnel, approvals, seat states, meal counts,
 * check-ins) and it costs a few indexed queries, no extra writes and no
 * version column that can drift out of sync.
 *
 * S-17 (full-team round, Phase 2): the hold-request fingerprint
 * (requestsVersion, below) folds in here, so the dashboard's ONE
 * 3 s version tick also learns about request decisions — a denial
 * changes no seat, so without this the dashboard would never notice
 * it. The approval queue refreshes off the same tick instead of its
 * own 3 s interval (see ApprovalQueue refreshSignal). The frozen
 * flag (f) is in here for the same reason: the approvals GET sweeps
 * deadline-passed requests, and the sweep used to be triggered by
 * that 3 s interval — without a fingerprint move at the deadline,
 * a dashboard left open across the deadline would never sweep.
 * Both additions ride on reads the fingerprint already makes (one
 * indexed COUNT + one column on the event row it already fetches).
 */
export async function eventVersion(eventId: string): Promise<string> {
  return hashFingerprint(await collectEventFingerprint(eventId));
}

/** The aggregate reads behind eventVersion, serialised in the
 * original key order (g/a/s/m/c/o/r/f) so the hash input — and
 * therefore every version string a client already holds — is
 * byte-identical to the hub version. */
async function collectEventFingerprint(eventId: string): Promise<string> {
  const db = await getDb();
  const guestCounts = rows<{ status: string; n: number }>(
    await db
      .prepare(
        `SELECT status, COUNT(*) AS n FROM guests WHERE event_id = ? GROUP BY status`,
      )
      .all(eventId),
  );
  const approved = row<{ n: number }>(
    await db
      .prepare(`SELECT COUNT(*) AS n FROM guests WHERE event_id = ? AND approved = 1`)
      .get(eventId),
  );
  const seatCounts = rows<{ status: string; n: number }>(
    await db
      .prepare(
        `SELECT status, COUNT(*) AS n FROM seats WHERE event_id = ? GROUP BY status`,
      )
      .all(eventId),
  );
  const meals = rows<{ meal: string | null; n: number }>(
    await db
      .prepare(
        `SELECT meal, COUNT(*) AS n FROM guests
         WHERE event_id = ? AND status IN ('CONFIRMED', 'ARRIVED') AND meal IS NOT NULL
         GROUP BY meal`,
      )
      .all(eventId),
  );
  const checkins = await countDoorCheckins(eventId);
  // v2.12 (Wave 3, Worker C): the general-link open count is shown
  // on the dashboard (LinksPanel), so the fingerprint must move when
  // it moves — otherwise the host's count only updates after a manual
  // reload. One scalar read on the event row. S-17: the same row
  // also carries numbers_deadline — the frozen flag (f) below moves
  // the fingerprint the moment the deadline passes, so the
  // dashboard reloads and the approval queue's deadline sweep runs
  // (see the eventVersion header comment).
  const eventRow = row<{ n: number; deadline: string | null }>(
    await db
      .prepare(`SELECT general_link_opens AS n, numbers_deadline AS deadline FROM events WHERE id = ?`)
      .get(eventId),
  );
  return JSON.stringify({
    g: guestCounts,
    a: approved?.n ?? 0,
    s: seatCounts,
    m: meals,
    c: checkins,
    o: eventRow?.n ?? 0,
    r: await requestsVersion(eventId),
    f: isNumbersFrozen({ numbersDeadline: eventRow?.deadline ?? null }) ? 1 : 0,
  });
}

/** Small FNV-1a hash — the version only needs to change when data does. */
function hashFingerprint(fingerprint: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < fingerprint.length; i++) {
    h ^= fingerprint.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/**
 * Change fingerprint for this event's seat requests — count + latest
 * decision time. Moved here from hold-requests.ts in S-17 (full-team
 * round, Phase 2): it now folds into eventVersion above, so one
 * fingerprint covers requests too — a denial changes NO seat (so the
 * seat/guest COUNTs do not move), but it moves this fingerprint, so
 * the waiting guest AND the host dashboard learn approval AND denial
 * within one 3 s poll cycle without re-downloading the hall on every
 * tick. The invite version route still returns it alongside `version`
 * for the guest's own poller. One indexed COUNT (idx_hold_requests_event).
 */
export async function requestsVersion(eventId: string): Promise<string> {
  const db = await getDb();
  const found = row<{ n: number; latest: string | null }>(
    await db
      .prepare(
        `SELECT COUNT(*) AS n, MAX(decided_at) AS latest FROM seat_hold_requests WHERE event_id = ?`,
      )
      .get(eventId),
  );
  return `${found?.n ?? 0}:${found?.latest ?? ""}`;
}
