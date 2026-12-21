/**
 * Live fingerprints (feature boundaries row 5, slice 5C; plan E2,
 * Group E) — extracted from the events hub (events.ts) inside the
 * feature. The public index re-exports eventVersion/requestsVersion,
 * so app routes keep importing @/features/events and the guests
 * invite-payload keeps the retained @/lib/events shim (R3) — no
 * caller surface changes, no deep imports (R2).
 *
 * Slice H (query-explosion audit): the seven aggregate reads this
 * fingerprint used to issue SEQUENTIALLY on every 3 s poll tick
 * (guest counts, approved, seat counts, meals, check-ins, event
 * row, requests) are now ONE statement — a UNION ALL of tagged
 * aggregate branches — and eventVersionWithRequests returns the
 * requests fingerprint from that same statement, so the invite
 * version route and invite payload no longer re-query it. Same
 * inputs, same JSON shape, same FNV-1a hash; grouped branches are
 * sorted by key before hashing (the old GROUP BY order was
 * store-defined, so a version could differ across stores for
 * identical data — one spurious refetch at deploy, then stable).
 *
 * Server-only: imports the database — client components must never
 * import the feature index that re-exports this (1d lesson).
 */
import { tokenLookupHash } from "@/lib/guest-credentials";
import { getDb, row, rows } from "@/lib/db";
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
  return (await eventVersionWithRequests(eventId)).version;
}

/**
 * eventVersion, or null when the event does not exist — from the
 * SAME one aggregate statement (its 'o' branch reads the event
 * row). The dashboard version route used to pay a separate
 * getEvent() SELECT * before the fingerprint on every 3 s poll
 * just to answer 404; existence now rides the statement it
 * already runs (hardening slice A: 2 statements → 1 per poll).
 */
export async function eventVersionIfExists(
  eventId: string,
): Promise<string | null> {
  const fp = await collectEventFingerprint("?", [eventId]);
  return fp.exists ? hashFingerprint(fp.json) : null;
}

/** eventVersion + the requests fingerprint it folds in, from the
 * ONE aggregate statement below. Callers that return both (invite
 * version route, invite payload) use this instead of paying a
 * second requestsVersion query for a value already computed. */
export async function eventVersionWithRequests(
  eventId: string,
): Promise<{ version: string; requestsVersion: string }> {
  const fp = await collectEventFingerprint("?", [eventId]);
  return { version: hashFingerprint(fp.json), requestsVersion: fp.requests };
}

/**
 * Invite version poll by guest token — ONE statement total
 * (maturity slice B). The route used to pay getGuestByToken
 * (SELECT * — token, entry code, phone, answers and all) just to
 * learn eventId + status, then the fingerprint statement: 2
 * statements × every open invitation every 3 s (300 guests =
 * 200 statements/s). Now the fingerprint branches scope by a
 * token subquery and two extra branches carry the guest's own
 * status + event id, so the hot path is 1 statement and no guest
 * PII crosses DB->app. Null = no such token (the route then pays
 * the rare tombstone lookup). Access/lifetime gates still run
 * after, on the returned eventId, exactly as before.
 */
export async function inviteVersionByToken(token: string): Promise<{
  version: string;
  requestsVersion: string;
  guestStatus: string;
  eventId: string;
} | null> {
  // Hash-first with the legacy plaintext branch in the SAME
  // statement (052 transition): a not-yet-backfilled legacy guest
  // must not read as deleted, and the poll stays one statement.
  let fp;
  try {
    fp = await collectEventFingerprint(
      "(SELECT event_id FROM guests WHERE token_hash = ? OR token = ?)",
      [tokenLookupHash(token), token],
      true,
    );
  } catch {
    // Pre-052 schema (migration tests): plaintext scope only.
    fp = await collectEventFingerprint(
      "(SELECT event_id FROM guests WHERE token = ?)",
      [token],
      true,
    );
  }
  if (fp.guestStatus === null || fp.guestEventId === null) return null;
  return {
    version: hashFingerprint(fp.json),
    requestsVersion: fp.requests,
    guestStatus: fp.guestStatus,
    eventId: fp.guestEventId,
  };
}

/** The aggregate reads behind eventVersion, serialised in the
 * original key order (g/a/s/m/c/o/r/f). One statement: each branch
 * is tagged (kind) so the grouped dimensions (guest status, seat
 * status, meal) keep every value — no status/meal can be silently
 * dropped by a hard-coded list. Branch order in the result is not
 * relied on; grouped rows are sorted by key in code. */
async function collectEventFingerprint(
  scopeSql: string,
  params: string[],
  byToken = false,
): Promise<{
  json: string;
  requests: string;
  exists: boolean;
  guestStatus: string | null;
  guestEventId: string | null;
}> {
  const db = await getDb();
  // scopeSql is one of the literals built above ("?" or the token
  // subquery) — never caller text. Every branch binds `params`;
  // the guest branches bind the same credential params (hash +
  // legacy plaintext during the 052 transition, or the raw token
  // alone on a pre-052 schema).
  const guestWhere = params.length > 1
    ? "token_hash = ? OR token = ?"
    : "token = ?";
  const guestBranches = byToken
    ? ` UNION ALL SELECT 'u', status, 0 FROM guests WHERE ${guestWhere}
        UNION ALL SELECT 'v', event_id, 0 FROM guests WHERE ${guestWhere}`
    : "";
  const found = rows<{ kind: string; k: string | null; n: number }>(
    await db
      .prepare(
        `SELECT 'g' AS kind, status AS k, COUNT(*) AS n FROM guests WHERE event_id = ${scopeSql} GROUP BY status
         UNION ALL SELECT 'a', NULL, COUNT(*) FROM guests WHERE event_id = ${scopeSql} AND approved = 1
         UNION ALL SELECT 's', status, COUNT(*) FROM seats WHERE event_id = ${scopeSql} GROUP BY status
         UNION ALL SELECT 'm', meal, COUNT(*) FROM guests
           WHERE event_id = ${scopeSql} AND status IN ('CONFIRMED', 'ARRIVED') AND meal IS NOT NULL
           GROUP BY meal
         UNION ALL SELECT 'c', NULL, COUNT(*) FROM checkin_events ce
           JOIN guests g ON g.id = ce.guest_id WHERE g.event_id = ${scopeSql}
         UNION ALL SELECT 'o', numbers_deadline, general_link_opens FROM events WHERE id = ${scopeSql}
         UNION ALL SELECT 'r', MAX(decided_at), COUNT(*) FROM seat_hold_requests WHERE event_id = ${scopeSql}${guestBranches}`,
      )
      .all(...Array.from({ length: byToken ? 9 : 7 }, () => params).flat()),
  );
  const grouped = (kind: string) =>
    found
      .filter((r) => r.kind === kind)
      .map((r) => ({ status: r.k, n: Number(r.n) }))
      .sort((x, y) => String(x.status).localeCompare(String(y.status)));
  const scalar = (kind: string) =>
    Number(found.find((r) => r.kind === kind)?.n ?? 0);
  const eventRow = found.find((r) => r.kind === "o");
  const reqRow = found.find((r) => r.kind === "r");
  const guestStatus = found.find((r) => r.kind === "u")?.k ?? null;
  const guestEventId = found.find((r) => r.kind === "v")?.k ?? null;
  const requests = `${Number(reqRow?.n ?? 0)}:${reqRow?.k ?? ""}`;
  return {
    exists: eventRow !== undefined,
    guestStatus,
    guestEventId,
    requests,
    json: JSON.stringify({
      g: grouped("g"),
      a: scalar("a"),
      s: grouped("s"),
      m: found
        .filter((r) => r.kind === "m")
        .map((r) => ({ meal: r.k, n: Number(r.n) }))
        .sort((x, y) => String(x.meal).localeCompare(String(y.meal))),
      c: scalar("c"),
      o: Number(eventRow?.n ?? 0),
      r: requests,
      f: isNumbersFrozen({ numbersDeadline: eventRow?.k ?? null }) ? 1 : 0,
    }),
  };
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
