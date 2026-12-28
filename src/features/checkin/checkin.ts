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
import { getDb, lockOperationId, row, rows, withTransaction, nowIso, type DbAdapter } from "@/lib/db";
import { newId } from "@/lib/tokens";
import { getGuestByEntryCode, getGuestById } from "@/lib/guests";
import type { CheckInMethod } from "@/lib/types";
import type { CheckInEvent, CheckInResult } from "@/lib/shared/checkin-types";
import { doorSectionDecision, parseHallSections } from "@/lib/shared/hall-sections";
import { emitGuestCheckedIn } from "@/lib/automation/agent-events-domain";

const CONFLICT_RESULT: CheckInResult = {
  ok: false,
  error: "CONFLICT",
  message: "This operation id was already used for a different check-in",
};

/**
 * The guest's table/seat labels for the door card, bound to the
 * guest's own event: a corrupt/pre-composite-FK booking naming
 * another event's seat or table reads as no seat (null labels),
 * never that event's labels. One copy for replay, duplicate and
 * first entry — the three answers must not drift.
 */
async function seatLabels(
  tx: DbAdapter,
  guestId: string,
  eventId: string,
): Promise<{ tableLabel: string | null; seatLabel: string | null }> {
  const seat = row<Record<string, unknown>>(
    await tx
      .prepare(
        `SELECT t.label AS table_label, s.label AS seat_label
         FROM bookings b
         JOIN seats s ON s.id = b.seat_id AND s.event_id = ?
         JOIN tables t ON t.id = s.table_id AND t.event_id = s.event_id
         WHERE b.guest_id = ? LIMIT 1`,
      )
      .get(eventId, guestId),
  );
  return {
    tableLabel: (seat?.table_label as string | null) ?? null,
    seatLabel: (seat?.seat_label as string | null) ?? null,
  };
}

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
 *
 * Tenant scope: a SCOPED scan (eventId set) whose payload guest is
 * not in that event must not learn that its operation id already
 * landed in ANOTHER event — CONFLICT there would distinguish
 * "id+code pair exists over there" from a fresh unknown code,
 * which answers NOT_FOUND. So a foreign prior reads as fresh and
 * the main flow answers the same NOT_FOUND; no write is reached on
 * that path. Reusing a foreign id for this event's OWN guest still
 * conflicts: the id namespace is global (UNIQUE operation_id), the
 * insert would collide, and CONFLICT is the only honest answer.
 */
async function replayOrConflict(
  tx: DbAdapter,
  event: CheckInEvent,
  method: CheckInMethod,
): Promise<CheckInResult | null> {
  const prior = row<Record<string, unknown>>(
    await tx
      .prepare(
        `SELECT ce.guest_id, ce.method, ce.scanned_at, g.name AS guest_name
         FROM checkin_events ce
         JOIN guests g ON g.id = ce.guest_id WHERE ce.operation_id = ?`,
      )
      .get(event.operationId),
  );
  const payloadGuest = event.guestId
    ? await getGuestById(event.guestId)
    : event.code
      ? await getGuestByEntryCode(event.code)
      : undefined;
  // The payload names a guest of the scoped event (or the scan is
  // unscoped, where the code itself is the credential).
  const payloadInScope =
    !event.eventId || payloadGuest?.eventId === event.eventId;
  if (!prior) {
    // A pending walk-in has no checkin_events row yet — its id
    // lives on the guest row. Reusing it for a scan is a conflict,
    // not a fresh operation — unless the walk-in is another
    // event's and the payload is not this event's guest (above).
    // Pre-032 databases have no such column: no walk-ins exist
    // there, so the honest answer is "fresh".
    try {
      const walkin = row<{ id: string; event_id: string }>(
        await tx
          .prepare(`SELECT id, event_id FROM guests WHERE walkin_operation_id = ?`)
          .get(event.operationId),
      );
      if (!walkin) return null;
      if (event.eventId && walkin.event_id !== event.eventId && !payloadInScope) {
        return null;
      }
      return CONFLICT_RESULT;
    } catch {
      return null;
    }
  }
  const priorGuest = await getGuestById(prior.guest_id as string);
  if (
    event.eventId &&
    priorGuest &&
    priorGuest.eventId !== event.eventId &&
    !payloadInScope
  ) {
    return null;
  }
  if (event.walkin) return CONFLICT_RESULT;
  const priorMethod = (prior.method as string | null) ?? null;
  if (
    !payloadGuest ||
    payloadGuest.id !== (prior.guest_id as string) ||
    (event.eventId !== undefined && event.eventId !== priorGuest?.eventId) ||
    (priorMethod !== null && priorMethod !== method)
  ) {
    return CONFLICT_RESULT;
  }
  const seat = await seatLabels(
    tx,
    prior.guest_id as string,
    priorGuest?.eventId ?? event.eventId ?? "",
  );
  return {
    ok: true,
    guestId: prior.guest_id as string,
    guestName: prior.guest_name as string,
    tableLabel: seat.tableLabel,
    seatLabel: seat.seatLabel,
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
    // Operation-id lock FIRST (hardening slice B, see
    // lockOperationId): the guest-row lock below serialises
    // same-guest scans, but one operation id raced for two
    // different guests took two different guest locks and the
    // loser hit the operation_id UNIQUE constraint as a 500
    // instead of CONFLICT/replay. One global lock order:
    // operation id, then guest row.
    await lockOperationId(tx, event.operationId);
    // Resolve WHO this is first (identity only), then lock that
    // guest's row before judging anything (market-ops slice C):
    // on Postgres READ COMMITTED two door devices scanning the same
    // guest at once both read checked_in_at NULL, both wrote, and
    // the second overwrote the entry time while both claimed
    // "first entry" — and a parallel replay of one operation id
    // died on the UNIQUE constraint instead of replaying. SQLite
    // serialises writers (BEGIN IMMEDIATE), so it never showed
    // there. FOR UPDATE makes the second scan wait, then re-read
    // the committed entry and answer duplicate/replay honestly —
    // the booking lockGuestRow pattern. An unknown code/id has no
    // row to lock: replay/conflict is still judged first so id
    // reuse answers CONFLICT, never a fresh unknown-code.
    const identity = event.guestId
      ? await getGuestById(event.guestId)
      : event.code
        ? await getGuestByEntryCode(event.code)
        : undefined;
    if (identity && tx.kind === "pg") {
      await tx
        .prepare(`SELECT id FROM guests WHERE id = ? FOR UPDATE`)
        .get(identity.id);
    }
    // Layer 1 — raw id dedup, WITH payload comparison (notes round
    // 2, defect 1): replaying an operation id with the SAME payload
    // returns its original result; reusing the id for a DIFFERENT
    // check-in is a CONFLICT (409), never the first guest's ok.
    const replay = await replayOrConflict(tx, event, method);
    if (replay) return replay;

    // The guest, re-read under the lock (scan / typed code, or
    // manual by id — the server resolves their code itself, so the
    // credential never travels to the door device). A guestId that
    // names no guest — or a guest from another event — answers the
    // same "unknown code": a manual id must not reveal that the
    // guest exists at all.
    const guest = identity ? await getGuestById(identity.id) : undefined;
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

    // Recovery4-B2: a DECLINED guest is refused by manual check-in,
    // as the door UI already promises ("the server refuses them
    // too, 409 NOT_CONFIRMED", no button shown). The booking gate
    // below only caught them on a seated event with no booking —
    // seatless events (and a stale host booking) let a declined
    // guest in by name and flipped them to ARRIVED. Every method:
    // a QR scan of a declined guest is the same refusal (REC-4
    // union un-scoped the manual-only gate). An already-
    // entered guest keeps their entry-time truth (layer 2 below).
    if (guest.status === "DECLINED" && !guest.checkedInAt) {
      return {
        ok: false,
        error: "NOT_CONFIRMED",
        message: "This guest said they are not coming",
      };
    }

    // E11: two gates, two teams — this gate admits only its hall.
    // Tolerant read: a pre-043 database has no column (one hall).
    let sections = null;
    try {
      const evRow = row<{ hall_sections: string | null }>(
        await tx.prepare(`SELECT hall_sections FROM events WHERE id = ?`).get(guest.eventId),
      );
      sections = parseHallSections(evRow?.hall_sections ?? null);
    } catch { sections = null; }
    const decision = doorSectionDecision(sections, guest.sectionId, event.sectionId ?? null);
    if (decision !== "admit") {
      return {
        ok: false,
        error: "WRONG_HALL",
        // REC-4A: the decision rides the refusal — collapsing the
        // three cases into one "other hall" notice sent unassigned
        // guests away from the host and guests at the right gate
        // away from a device that simply had not chosen its lane.
        hallDecision: decision,
        // Already inside? The original entry time is the
        // anti-passback signal; a hall refusal must not mask it.
        // Time only — no name/seat card for the other hall's gate.
        ...(guest.checkedInAt ? { enteredAt: guest.checkedInAt } : {}),
        message:
          decision === "wrong-hall"
            ? "This invitation is for the other hall — please use that hall's entrance"
            : decision === "unassigned"
              ? "This guest has no hall assigned yet — please ask the host"
              : "Choose which hall this gate is for, then scan again",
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
      // Tenant scope: only a booking onto THIS event's seat counts
      // as the host-booked exception — a corrupt booking naming
      // another event's seat must not let an unconfirmed guest in.
      const booked = row<{ n: number }>(
        await tx
          .prepare(
            `SELECT COUNT(*) AS n FROM bookings b
             JOIN seats s ON s.id = b.seat_id AND s.event_id = ?
             WHERE b.guest_id = ?`,
          )
          .get(guest.eventId, guest.id),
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
      const seat = await seatLabels(tx, guest.id, guest.eventId);
      return {
        ok: true,
        guestId: guest.id,
        guestName: guest.name,
        tableLabel: seat.tableLabel,
        seatLabel: seat.seatLabel,
        enteredAt: guest.checkedInAt,
        alreadyEntered: true,
        duplicateScan: true,
        isSample: guest.isSample,
      };
    }

    // First entry: record the scan moment, not the arrival moment.
    // Conditional (checked_in_at IS NULL) as belt-and-braces under
    // the row lock: if a writer that does not take the lock (host
    // walk-in admit) landed first, this scan is a duplicate with
    // THEIR entry time, never an overwrite claiming first entry.
    const first = await tx.prepare(
      `UPDATE guests SET checked_in_at = ?, status = 'ARRIVED'
       WHERE id = ? AND event_id = ? AND checked_in_at IS NULL`,
    ).run(event.scannedAt, guest.id, guest.eventId);
    if (first.changes === 0) {
      const fresh = await getGuestById(guest.id);
      await tx.prepare(
        `INSERT INTO checkin_events (id, guest_id, operation_id, scanned_at, received_at, device_label, method)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        newId(), guest.id, event.operationId, event.scannedAt,
        nowIso(), event.deviceLabel ?? null, method,
      );
      // REC-4A: same seat labels as replay/duplicate/first entry —
      // this path answered nulls, so the door team could not guide
      // a guest who had just entered through the racing writer.
      const seat = await seatLabels(tx, guest.id, guest.eventId);
      return {
        ok: true,
        guestId: guest.id,
        guestName: guest.name,
        tableLabel: seat.tableLabel,
        seatLabel: seat.seatLabel,
        enteredAt: fresh?.checkedInAt ?? event.scannedAt,
        alreadyEntered: true,
        duplicateScan: true,
        isSample: guest.isSample,
      };
    }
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
    // Automation emit (off by default): first entry only — the
    // duplicate-scan paths above return before this point.
    await emitGuestCheckedIn(guest.eventId, guest.id);
    const seat = await seatLabels(tx, guest.id, guest.eventId);
    return {
      ok: true,
      guestId: guest.id,
      guestName: guest.name,
      tableLabel: seat.tableLabel,
      seatLabel: seat.seatLabel,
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
            result.error === "WRONG_HALL" ||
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
