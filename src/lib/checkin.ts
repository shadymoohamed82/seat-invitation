/**
 * QR check-in.
 *
 * BEST PRACTICE (researched, offline-first sync):
 * - Every scan carries a CLIENT-GENERATED operation id. The server claims
 *   it before applying anything, so a retried scan is a no-op instead of a
 *   second entry. Same id + different content is a 409, never a silent
 *   overwrite.
 * - Two layers of idempotency: (1) raw id dedup on operation_id,
 *   (2) semantic idempotency — check-in is a state transition, so a second
 *   scan of an already-entered guest returns the ORIGINAL entry time
 *   instead of counting twice.
 * - The scan is judged against WHEN IT HAPPENED (scanned_at, the device's
 *   clock at scan time), not when it arrived — a queued scan from 19:02
 *   counts at 19:02 even if it syncs at 19:20.
 * - The outbox on the device (see src/lib/checkin-queue.ts) is FIFO and
 *   drains automatically when connectivity returns; each result is
 *   reported per event, never all-or-nothing.
 */
import { getDb, row, rows, withTransaction, nowIso, type DbAdapter } from "./db";
import { newId } from "./tokens";
import { getGuestByEntryCode, getGuestById } from "./guests";
import type { CheckInMethod } from "./types";
// Entry-code shape lives in a client-safe module (see entry-code.ts):
// the door page imports it directly, so it must never pull in the
// database layer. Re-exported here so server callers keep one import.
export { ENTRY_CODE_RE, isEntryCodeFormat } from "./entry-code";

export type CheckInResult =
  | { ok: true; guestId: string; guestName: string; tableLabel: string | null; seatLabel: string | null; enteredAt: string; alreadyEntered: boolean; /** Wave 4 Slice 4: a DIFFERENT operation found the guest already inside (second device/scan) — a named duplicate at sync, earliest entry wins. Absent on replay of the same operation. */ duplicateScan?: boolean; /** Living Demo (migration 020): the guest is one of the demo's labelled samples — the result card badges them. */ isSample: boolean }
  | { ok: false; error: "NOT_FOUND" | "CONFLICT" | "NOT_CONFIRMED" | "NOT_APPROVED"; message: string };

/** Entry-code shape: two letters, four alphanumerics, two alphanumerics
 * ("QW-XR95-PP"). Client AND server use it: a code that cannot match
 * is "invalid code" immediately — it must never reach the database,
 * and never enter the offline outbox (v2.5, A7). Lives in
 * ./entry-code (client-safe); re-exported above. */

export interface CheckInEvent {
  operationId: string;
  /**
   * The entry code (scan / typed-code path). Omitted on the manual
   * path: a manual check-in names the guest by id instead, and the
   * server resolves their code itself — the code never travels to
   * the door device. Exactly one of `code` / `guestId` must be set.
   */
  code?: string;
  /** The guest, for the manual path (door detail / offline outbox). */
  guestId?: string;
  /**
   * How the guest entered (full-team round, Phase 2, door mode —
   * design §5). Recorded on checkin_events.method. Absent on old
   * callers (pre-method outbox entries, tests that predate the
   * column) reads as 'qr' — the historic default path — except the
   * manual route, which always sets its own method explicitly.
   */
  method?: CheckInMethod;
  scannedAt: string; // ISO, when the scan happened on the device
  deviceLabel?: string;
  /**
   * Optional event scope (v1.4): when the door page was opened from a
   * dashboard (`/checkin?event=<id>`), a code only works for THAT
   * event — a code from another event the same night is rejected, so
   * two dinners at one venue cannot check each other's guests in.
   * Omitted (a bare door device) means "any event", exactly as before.
   */
  eventId?: string;
  /** v2.5 (B): the door PIN, when the host set one for the scoped event. */
  pin?: string;
  /** Wave 4 Slice 4: an offline walk-in — name + party size recorded
   * at the door; sync creates the guest under the host's policy. */
  walkin?: { name: string; partySize: number };
}

const CONFLICT_RESULT: CheckInResult = {
  ok: false,
  error: "CONFLICT",
  message: "This operation id was already used for a different check-in",
};

/**
 * Layer 1 of idempotency: an operation id that already landed.
 * Returns the stored result for a true replay (same payload), a
 * CONFLICT for id reuse with different content, or null when the id
 * is fresh. Payload identity is the resolved guest + method + event
 * scope. scannedAt/deviceLabel are metadata (a retry stamped later
 * is still the same operation — the walk-in precedent), and the PIN
 * is a credential: never compared, never stored. An id minted for a
 * walk-in cannot be replayed as a scan either (and vice versa in
 * the door-rush store): operation ids are one namespace.
 */
async function replayOrConflict(
  tx: DbAdapter,
  event: CheckInEvent,
  method: CheckInMethod,
): Promise<CheckInResult | null> {
  const prior = row<Record<string, unknown>>(
    await tx
      .prepare(
        `SELECT ce.*, g.name AS guest_name FROM checkin_events ce
         JOIN guests g ON g.id = ce.guest_id WHERE ce.operation_id = ?`,
      )
      .get(event.operationId),
  );
  if (!prior) {
    // A pending walk-in has no checkin_events row yet — its id
    // lives on the guest row. Reusing it for a scan is a conflict,
    // not a fresh operation. Pre-032 databases have no such column:
    // no walk-ins exist there, so the honest answer is "fresh".
    try {
      const walkin = row<{ id: string }>(
        await tx
          .prepare(`SELECT id FROM guests WHERE walkin_operation_id = ?`)
          .get(event.operationId),
      );
      return walkin ? CONFLICT_RESULT : null;
    } catch {
      return null;
    }
  }
  if (event.walkin) return CONFLICT_RESULT;
  const payloadGuest = event.guestId
    ? await getGuestById(event.guestId)
    : event.code
      ? await getGuestByEntryCode(event.code)
      : undefined;
  const priorGuest = await getGuestById(prior.guest_id as string);
  const priorMethod = (prior.method as string | null) ?? null;
  if (
    !payloadGuest ||
    payloadGuest.id !== (prior.guest_id as string) ||
    (event.eventId !== undefined && event.eventId !== priorGuest?.eventId) ||
    (priorMethod !== null && priorMethod !== method)
  ) {
    return CONFLICT_RESULT;
  }
  const seat = row<Record<string, unknown>>(
    await tx
      .prepare(
        `SELECT t.label AS table_label, s.label AS seat_label
         FROM bookings b JOIN seats s ON s.id = b.seat_id
         JOIN tables t ON t.id = s.table_id WHERE b.guest_id = ? LIMIT 1`,
      )
      .get(prior.guest_id as string),
  );
  return {
    ok: true,
    guestId: prior.guest_id as string,
    guestName: prior.guest_name as string,
    tableLabel: (seat?.table_label as string | null) ?? null,
    seatLabel: (seat?.seat_label as string | null) ?? null,
    // The guest's first entry time is the truth; the row's
    // scanned_at is this operation's stamp (a duplicate-scan row
    // records when THAT scan happened).
    enteredAt: priorGuest?.checkedInAt ?? (prior.scanned_at as string),
    alreadyEntered: true,
    isSample: priorGuest?.isSample ?? false,
  };
}

export async function checkIn(event: CheckInEvent): Promise<CheckInResult> {
  return await withTransaction(async (tx) => {
    // The method rides with the entry (design §5) — every row
    // records how the guest came in. Old callers omit it; 'qr' is
    // the historic default path. A manual caller always sets its
    // own method (manual-name / manual-host-confirmed), never the
    // default.
    const method: CheckInMethod = event.method ?? "qr";
    // Layer 1 — raw id dedup, WITH payload comparison (notes round
    // 2, defect 1): replaying an operation id with the SAME payload
    // returns its original result; reusing the id for a DIFFERENT
    // check-in is a CONFLICT (409), never the first guest's ok.
    const replay = await replayOrConflict(tx, event, method);
    if (replay) return replay;

    // The guest, by code (scan / typed) or by id (manual — the door
    // detail names the guest, and the server resolves their code
    // itself, so the credential never travels to the door device).
    // A guestId that names no guest — or a guest from another event
    // — answers the same "unknown code": a manual id must not reveal
    // that the guest exists at all.
    const guest = event.guestId
      ? await getGuestById(event.guestId)
      : event.code
        ? await getGuestByEntryCode(event.code)
        : undefined;
    if (!guest) {
      return { ok: false, error: "NOT_FOUND", message: "Unknown entry code" };
    }

    // Event scope (v1.4): a scoped scan only works for its own event.
    // The answer is the same "unknown code" — a code from another
    // event must not reveal that it exists at all.
    if (event.eventId && guest.eventId !== event.eventId) {
      return { ok: false, error: "NOT_FOUND", message: "Unknown entry code" };
    }

    // Market-readiness (C#10, Shady 2026-12-09): the door enforces
    // the host's approval decision. A general-link guest whose
    // approval is still pending (approved = 0) is REFUSED with a
    // "waiting for host approval" message — the code is real, the
    // guest is visible to the host as pending approval, but they
    // do not enter. This gate sits BEFORE the seatless let-in below
    // on purpose: the seatless rule ("an INVITED guest with a valid
    // code is let in as ARRIVED with no confirm step") is for
    // invited (approved) guests, not for guests the host has not
    // approved yet. The hold path already refuses the same guest
    // (hold-requests.ts NOT_APPROVED), so the door is the last
    // hole, not the first — and the manual name-list path and the
    // offline outbox both call checkIn(), so the gate covers them
    // too. An already-entered guest cannot be un-approved (no
    // un-approve API exists), so the replay/already-entered paths
    // above the gate are unaffected.
    if (!guest.approved) {
      return {
        ok: false,
        error: "NOT_APPROVED",
        message: "The host hasn't approved this invitation yet",
      };
    }

    // v2.5 (A6): only a guest WITH a booking may enter. An
    // invited-but-unconfirmed guest with no booking used to be let in
    // and counted confirmed while their table stayed empty — the door
    // invented a confirmation the guest never made. Now the door
    // refuses with "no confirmed booking", and attendance still
    // counts only confirmed guests, by seats.
    // One exception: a guest whose seat the HOST already booked for
    // them (VIP assign) — the host confirmed that booking by
    // assigning it, so the door honours it even if the guest never
    // tapped confirm themselves. The table is not empty.
    // Phase 3 (M4): a seatless event has no bookings by construction
    // — "no confirmed booking" is the NORMAL state there, not a
    // refusal. The bookings-count check is skipped when the event
    // has no tables (counted on the transaction, so a venue change
    // landing mid-scan cannot flip the gate). A seated event keeps
    // the gate exactly as before. Note the consequence, stated
    // plainly: on a seatless event an INVITED guest with a valid
    // code is let in and becomes ARRIVED — the wedding name-list
    // case ("whoever comes, comes") needs the door to work without
    // a prior confirm tap; the code itself is the credential, and
    // there is no table that could stay empty.
    const tableCount = row<{ n: number }>(
      await tx
        .prepare(`SELECT COUNT(*) AS n FROM tables WHERE event_id = ?`)
        .get(guest.eventId),
    );
    const seatless = (tableCount?.n ?? 0) === 0;
    if (!seatless && guest.status !== "CONFIRMED" && guest.status !== "ARRIVED") {
      const booked = row<{ n: number }>(
        await tx
          .prepare(`SELECT COUNT(*) AS n FROM bookings WHERE guest_id = ?`)
          .get(guest.id),
      );
      if ((booked?.n ?? 0) === 0) {
        return {
          ok: false,
          error: "NOT_CONFIRMED",
          message: "This guest has no confirmed booking",
        };
      }
    }

    // Layer 2 — semantic idempotency: already entered → original time.
    if (guest.checkedInAt) {
      await tx.prepare(
        `INSERT INTO checkin_events (id, guest_id, operation_id, scanned_at, received_at, device_label, method)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        newId(),
        guest.id,
        event.operationId,
        event.scannedAt,
        nowIso(),
        event.deviceLabel ?? null,
        method,
      );
      const seat = row<Record<string, unknown>>(
        await tx
          .prepare(
            `SELECT t.label AS table_label, s.label AS seat_label
             FROM bookings b JOIN seats s ON s.id = b.seat_id
             JOIN tables t ON t.id = s.table_id WHERE b.guest_id = ? LIMIT 1`,
          )
          .get(guest.id),
      );
      return {
        ok: true,
        guestId: guest.id,
        guestName: guest.name,
        tableLabel: (seat?.table_label as string | null) ?? null,
        seatLabel: (seat?.seat_label as string | null) ?? null,
        enteredAt: guest.checkedInAt,
        alreadyEntered: true,
        duplicateScan: true,
        isSample: guest.isSample,
      };
    }

    // First entry: record the scan moment, not the arrival moment.
    await tx.prepare(`UPDATE guests SET checked_in_at = ?, status = 'ARRIVED' WHERE id = ?`).run(
      event.scannedAt,
      guest.id,
    );
    await tx.prepare(
      `INSERT INTO checkin_events (id, guest_id, operation_id, scanned_at, received_at, device_label, method)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      newId(),
      guest.id,
      event.operationId,
      event.scannedAt,
      nowIso(),
      event.deviceLabel ?? null,
      method,
    );
    const seat = row<Record<string, unknown>>(
      await tx
        .prepare(
          `SELECT t.label AS table_label, s.label AS seat_label
           FROM bookings b JOIN seats s ON s.id = b.seat_id
           JOIN tables t ON t.id = s.table_id WHERE b.guest_id = ? LIMIT 1`,
        )
        .get(guest.id),
    );
    return {
      ok: true,
      guestId: guest.id,
      guestName: guest.name,
      tableLabel: (seat?.table_label as string | null) ?? null,
      seatLabel: (seat?.seat_label as string | null) ?? null,
      enteredAt: event.scannedAt,
      alreadyEntered: false,
      isSample: guest.isSample,
    };
  });
}

/** Batch sync for the device outbox — per-event results, never all-or-nothing. */
export async function syncCheckIns(events: CheckInEvent[]): Promise<{
  accepted: { operationId: string; result: CheckInResult }[];
  rejected: { operationId: string; reason: string; error: string; permanent: boolean }[];
}> {
  const accepted: { operationId: string; result: CheckInResult }[] = [];
  const rejected: { operationId: string; reason: string; error: string; permanent: boolean }[] = [];
  for (const event of events) {
    try {
      const result = await checkIn(event);
      if (result.ok) accepted.push({ operationId: event.operationId, result });
      else
        rejected.push({
          operationId: event.operationId,
          reason: result.message,
          error: result.error,
          // v2.5 (A7): an unknown code, a guest with no confirmed
          // booking, or a guest the host has not approved yet will
          // NEVER succeed on retry — keeping it queued made "Sync
          // now" look broken forever. Only a transient failure (a
          // throw above) stays queued.
          permanent:
            result.error === "NOT_FOUND" ||
            result.error === "NOT_CONFIRMED" ||
            result.error === "NOT_APPROVED" ||
            result.error === "CONFLICT",
        });
    } catch (err) {
      rejected.push({
        operationId: event.operationId,
        reason: err instanceof Error ? err.message : "Unknown error",
        error: "ERROR",
        permanent: false,
      });
    }
  }
  return { accepted, rejected };
}

/* ==================================================================
 * v2.6 (P0-2) — "still outside" list for the door page.
 *
 * The door team sees who is still outside — name + table + status —
 * on the check-in page itself, from the same data the dashboard has,
 * without a second phone. Read-only, same 3s poll as the dashboard.
 * A guest who declined is not "outside": they are not coming.
 * ================================================================== */

export interface StillOutsideGuest {
  guestId: string;
  guestName: string;
  tableLabel: string | null;
  seatLabel: string | null;
  status: string;
  partySize: number;
  /**
   * Living Demo (migration 020): one of the demo's labelled
   * samples — the door and check-in lists badge the row. Read from
   * g.is_sample on the SELECT g.* row (absent on a pre-020 database
   * reads false, the is_vip precedent).
   */
  isSample: boolean;
  /**
   * DF-78: the door opens the guest detail from this row when
   * offline, so the row must carry everything the detail shows —
   * otherwise the offline detail silently loses the meal, the VIP
   * crown, the group distinguisher and the access flag the door
   * uses to tell two guests apart. Same audience as the guest
   * lookup (PIN-gated still-outside endpoint), so no new exposure.
   */
  meal: string | null;
  accessRequest: "entrance" | "step-free" | null;
  vip: boolean;
  groupName: string | null;
}

export async function stillOutside(eventId: string): Promise<{
  eventId: string;
  stillOutside: StillOutsideGuest[];
  /** General-link guests still waiting for the host's approval —
   * visible to the host as pending, never hidden, never counted
   * in `arrived` / `expected` (C#10). */
  pendingApproval: StillOutsideGuest[];
  arrived: number;
  expected: number;
  /** Wave 4 Slice 4: people who arrived in the last 10 minutes. */
  arrivedRecent: number;
}> {
  const db = await getDb();
  // VIP = booked at a VIP table — the same query as the guest lookup
  // (src/app/api/checkin/guests/route.ts). One query for the event.
  const vipGuestIds = new Set(
    rows<{ guest_id: string }>(
      await db
        .prepare(
          `SELECT DISTINCT b.guest_id AS guest_id
           FROM bookings b
           JOIN seats s ON s.id = b.seat_id
           JOIN tables t ON t.id = s.table_id
           WHERE s.event_id = ? AND t.vip = 1`,
        )
        .all(eventId),
    ).map((r) => r.guest_id),
  );
  // C#10: the list is APPROVED guests only. An unapproved
  // general-link guest used to appear here while `expected`
  // excluded them — so `arrived` (expected − outside) understated
  // reality by their party size and the door let them in anyway.
  // Now they live in `pendingApproval` below: visible to the host
  // as waiting, counted nowhere.
  const guests = rows<Record<string, unknown>>(
    await db
      .prepare(
        `SELECT g.*, t.label AS table_label, s.label AS seat_label
         FROM guests g
         LEFT JOIN bookings b ON b.guest_id = g.id
         LEFT JOIN seats s ON s.id = b.seat_id
         LEFT JOIN tables t ON t.id = s.table_id
         WHERE g.event_id = ? AND g.status IN ('INVITED', 'CONFIRMED') AND g.approved = 1
         ORDER BY g.created_at`,
      )
      .all(eventId),
  );
  const pendingRows = rows<Record<string, unknown>>(
    await db
      .prepare(
        `SELECT g.*, t.label AS table_label, s.label AS seat_label
         FROM guests g
         LEFT JOIN bookings b ON b.guest_id = g.id
         LEFT JOIN seats s ON s.id = b.seat_id
         LEFT JOIN tables t ON t.id = s.table_id
         WHERE g.event_id = ? AND g.status IN ('INVITED', 'CONFIRMED') AND g.approved = 0
         ORDER BY g.created_at`,
      )
      .all(eventId),
  );
  // One row per booking would duplicate a party of 4 four times — the
  // first seat is the party's table; the count is people, not rows.
  // Same mapping for the approved list and the pending-approval list.
  const toList = (rs: Record<string, unknown>[]): StillOutsideGuest[] => {
    const seen = new Map<string, StillOutsideGuest>();
    for (const g of rs) {
      const id = g.id as string;
      if (!seen.has(id)) {
        seen.set(id, {
          guestId: id,
          guestName: g.name as string,
          tableLabel: (g.table_label as string | null) ?? null,
          seatLabel: (g.seat_label as string | null) ?? null,
          status: g.status as string,
          partySize: g.party_size as number,
          isSample: (g.is_sample as number | null) === 1,
          meal: (g.meal as string | null) ?? null,
          accessRequest: (g.access_request as "entrance" | "step-free" | null) ?? null,
          vip: vipGuestIds.has(id),
          groupName: (g.group_name as string | null) ?? null,
        });
      }
    }
    return [...seen.values()];
  };
  const list = toList(guests);
  const pendingApproval = toList(pendingRows);
  // Step 3 (integration round, C#10-O3): people-units, like the door
  // view — the sentence "{arrived} of {expected} inside — {outside}
  // still outside" mixed guest ROWS (arrived was COUNT(*), outside
  // was the list length) with PEOPLE (expected is SUM(party_size)).
  // `arrived` is derived the door's way (expected − outside people,
  // DoorView.tsx) so the two surfaces agree in every state. Both
  // sides of the subtraction are approved-only now (C#10): the
  // door refuses unapproved guests, so a direct SUM over ARRIVED
  // could never count one — and the pending list is kept out of
  // both, so the sentence always adds up.
  const outsidePeople = list.reduce((sum, g) => sum + g.partySize, 0);
  const expected = row<{ n: number }>(
    await db
      .prepare(
        `SELECT COALESCE(SUM(party_size), 0) AS n FROM guests WHERE event_id = ? AND status != 'DECLINED' AND approved = 1`,
      )
      .get(eventId),
  )?.n ?? 0;
  const arrived = Math.max(0, expected - outsidePeople);
  const recentFrom = new Date(Date.now() - 10 * 60_000).toISOString();
  const arrivedRecent = row<{ n: number }>(
    await db
      .prepare(
        `SELECT COALESCE(SUM(party_size), 0) AS n FROM guests
         WHERE event_id = ? AND approved = 1 AND checked_in_at IS NOT NULL AND checked_in_at >= ?`,
      )
      .get(eventId, recentFrom),
  )?.n ?? 0;
  return { eventId, stillOutside: list, pendingApproval, arrived, expected, arrivedRecent };
}

/* ==================================================================
 * Full-team round, Phase 2, door mode — design §5: HOW each guest
 * entered, for the dashboard's per-guest tag + one-line breakdown.
 *
 * A guest checks in once (semantic idempotency), but a second
 * attempt still writes a row — with the SECOND attempt's method —
 * so the method that counts is the FIRST row's, by received_at
 * (server time of insert). The join happens in code, the same on
 * both stores; the query is one indexed scan over the event's
 * guests (idx_checkin_events_guest, migration 012).
 *
 * A database migrated with only 000 has no method column: the
 * query throws, and the honest answer is "unknown for everyone"
 * (an empty map), never a guessed method — the dashboard shows no
 * tag for those guests.
 * ================================================================== */

/** First-entry method per guest id, for one event. */
export async function checkinMethodsForEvent(
  eventId: string,
): Promise<Map<string, CheckInMethod>> {
  const first = new Map<string, CheckInMethod>();
  try {
    const db = await getDb();
    const found = rows<{ guest_id: string; method: string | null }>(
      await db
        .prepare(
          `SELECT ce.guest_id, ce.method FROM checkin_events ce
           JOIN guests g ON g.id = ce.guest_id
           WHERE g.event_id = ? AND ce.method IS NOT NULL
           ORDER BY ce.received_at ASC, ce.id ASC`,
        )
        .all(eventId),
    );
    for (const r of found) {
      if (!first.has(r.guest_id) && r.method) {
        first.set(r.guest_id, r.method as CheckInMethod);
      }
    }
  } catch {
    // Pre-013 database: no method column — unknown, not guessed.
    return new Map();
  }
  return first;
}

/** One-line breakdown of how the night ran: counts per method. */
export async function checkinMethodBreakdown(eventId: string): Promise<{
  qr: number;
  typedCode: number;
  manualName: number;
  manualHostConfirmed: number;
  walkIn: number;
}> {
  const methods = await checkinMethodsForEvent(eventId);
  const out = { qr: 0, typedCode: 0, manualName: 0, manualHostConfirmed: 0, walkIn: 0 };
  for (const m of methods.values()) {
    if (m === "qr") out.qr++;
    else if (m === "typed-code") out.typedCode++;
    else if (m === "manual-name") out.manualName++;
    else if (m === "manual-host-confirmed") out.manualHostConfirmed++;
    else if (m === "walk-in") out.walkIn++;
  }
  return out;
}
