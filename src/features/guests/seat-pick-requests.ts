/**
 * Seat-pick requests — the control dial in approval mode (v2.7).
 * (Feature boundaries row 4 (4B), D-4-6: moved verbatim from
 * src/lib/hold-requests.ts and renamed by concept; only the header
 * and import paths changed.)
 *
 * Naming: a seat-pick request is the APPROVAL hold — a guest's tap
 * asks the host, who approves or denies. It is NOT the booking
 * engine's 5-minute hold (holdSeat / HOLD_MINUTES, which takes the
 * seat server-timed) and NOT the HOLD_PENDING state. The export
 * names (HoldRequest, createHoldRequest, ...), the wire field
 * `holdRequests` and the DB table `seat_hold_requests` deliberately
 * keep their old vocabulary — renaming them is churn and risk for
 * zero behaviour; the public index adds SeatPick* type aliases so
 * new code can use the clear name.
 *
 * Competitor lesson (Vowana): self-pick needs a host control dial —
 * instant vs approval. The dial is `events.pick_mode` ("instant" is
 * the default and the behaviour every existing event already has;
 * "approval" means a guest's tap does NOT take the seat — it creates
 * a request the host approves or denies from the approval queue).
 *
 * Rules:
 * - A request names one guest + one seat. The seat must be free (or
 *   held-expired) at request time, and pass keep-apart + the
 *   accessible hold-back, exactly like a hold — a request for a seat
 *   the guest could never hold is refused at once, not queued.
 * - Approving performs the real hold (server-timed, HOLD_MINUTES)
 *   — if the seat was taken meanwhile, approval fails with
 *   SEAT_UNAVAILABLE and the request is marked denied with that
 *   reason, so the host never approves a seat that is gone.
 * - Denying (or a failed approval) ends the request; the guest keeps
 *   nothing. The guest's invitation polls the request status via the
 *   invite version endpoint (frontend agent wires the UI).
 * - Requests are per event and host-visible; they never auto-expire
 *   (the host decides), but an approved-then-expired hold behaves
 *   exactly like any other expired hold.
 *
 * Sibling wiring: getGuestById is a direct sibling import
 * (./guests, check6 internal-module concept); the seating engine
 * still comes through the booking/keep-apart/seating-rules shims
 * (R3 forbids importing the seating index). Server-only (imports
 * the database).
 */
import { getDb, row, rows, nowIso } from "@/lib/db";
import { newId } from "@/lib/tokens";
import { getGuestById } from "./guests";
import { getEvent } from "@/lib/events";
// Hall reads are seating-owned (row 5, 5D): via the venues shim (D-5-8, R3).
import { listTablesWithSeats } from "@/lib/venues";
import { isNumbersFrozen } from "@/lib/shared/numbers-deadline";
import { BookingError } from "@/lib/error-codes";
import { assertSeatEligible, holdSeat } from "@/lib/booking";
import { listKeepApart } from "@/lib/keep-apart";
import { evaluateSeatingRules, listSeatingRules } from "@/lib/seating-rules";
import {
  declinePendingRequests,
  KEEP_APART_HARD_REASON,
  loadApprovalClashTracker,
} from "./seat-pick-batch";

export interface HoldRequest {
  id: string;
  eventId: string;
  guestId: string;
  guestName: string;
  seatId: string;
  seatLabel: string;
  tableLabel: string;
  status: "pending" | "approved" | "denied";
  createdAt: string;
  decidedAt: string | null;
  /** The one-line reason a decline carries (host-entered, or the
   * system marker "numbers deadline passed"). Null when undecided
   * or declined without a reason. */
  reason: string | null;
  /** Party size of the requesting guest (host queue display). */
  partySize: number;
  /** Set when the request was auto-approved at creation (clean pick
   * + auto-approve-clean ON): the real hold's expiry. */
  holdExpiresAt?: string;
}

/** Hard/soft flag for one request — what the approval queue shows
 * and what approve-clean trusts. Hard = must never be approved
 * (keep-apart against someone already at that table). Soft = the
 * pick bends a rule the host stated (must-together / prefer-near /
 * VIP-near-stage against CURRENT bookings); the host may still
 * approve it knowingly. */
export interface RequestFlags {
  hard: boolean;
  soft: boolean;
  reasons: string[];
}

export async function flagHoldRequest(eventId: string, guestId: string, seatId: string): Promise<RequestFlags> {
  return (await flagHoldRequests(eventId, [{ guestId, seatId }]))[0];
}

/**
 * Slice H: batch form for the approval queue. The single-request
 * shape reloaded the whole hall (tables + seats), re-evaluated
 * every seating rule (rules + hall again) and re-listed the rules
 * FOR EACH pending request — P pending x R rules meant roughly
 * P x (10 + 4R) queries fanned out with Promise.all against the
 * pg pool (max 2) on every approvals load, which the dashboard
 * re-fetches whenever the version fingerprint moves. This loads
 * the shared context ONCE (hall, rules, warnings, keep-apart
 * pairs, guest names: a bounded ~8 queries however large P and R
 * are) and judges each request against it. Reasons, order and
 * hard/soft semantics are identical to the single-request path —
 * flagHoldRequest above delegates here so they cannot drift.
 */
export async function flagHoldRequests(
  eventId: string,
  requests: { guestId: string; seatId: string }[],
): Promise<RequestFlags[]> {
  if (requests.length === 0) return [];
  const db = await getDb();
  const tables = await listTablesWithSeats(eventId);
  const rules = await listSeatingRules(eventId);
  const warnings = await evaluateSeatingRules(eventId);
  const keepApart = await listKeepApart(eventId);
  const guestIds = [...new Set(requests.map((r) => r.guestId))];
  const nameRows = rows<{ id: string; name: string }>(
    await db
      .prepare(
        `SELECT id, name FROM guests
         WHERE event_id = ? AND id IN (${guestIds.map(() => "?").join(",")})`,
      )
      .all(eventId, ...guestIds),
  );
  const guestName = new Map(nameRows.map((r) => [r.id, r.name]));

  const tableOfGuest = new Map<string, string>();
  const tableOrder = new Map<string, number>();
  const seatTable = new Map<string, string>();
  // Guests occupying each table (booked, or live-held) — the
  // tableViolatesKeepApart occupancy rule, from the hall already
  // loaded instead of one COUNT per request.
  const occupants = new Map<string, Set<string>>();
  const now = nowIso();
  tables.forEach((t, i) => {
    tableOrder.set(t.label, i);
    const at = new Set<string>();
    for (const seat of t.seats) {
      seatTable.set(seat.id, t.id);
      if (seat.status === "BOOKED" && seat.bookedByGuestId) {
        tableOfGuest.set(seat.bookedByGuestId, t.label);
        at.add(seat.bookedByGuestId);
      }
      if (
        seat.status === "HELD" && seat.heldByGuestId &&
        seat.holdExpiresAt && seat.holdExpiresAt > now
      ) {
        at.add(seat.heldByGuestId);
      }
    }
    occupants.set(t.id, at);
  });
  const apartFrom = new Map<string, Set<string>>();
  for (const pair of keepApart) {
    for (const [a, b] of [[pair.guestAId, pair.guestBId], [pair.guestBId, pair.guestAId]]) {
      const set = apartFrom.get(a) ?? new Set<string>();
      set.add(b);
      apartFrom.set(a, set);
    }
  }
  const togetherWith = new Map<string, string[]>();
  for (const rule of rules) {
    if (rule.kind !== "must_together" || !rule.guestBId) continue;
    for (const [a, b] of [[rule.guestAId, rule.guestBId], [rule.guestBId, rule.guestAId]]) {
      togetherWith.set(a, [...(togetherWith.get(a) ?? []), b]);
    }
  }

  return requests.map(({ guestId, seatId }) => {
    const reasons: string[] = [];
    let hard = false;
    let soft = false;
    const tableId = seatTable.get(seatId);
    if (!tableId) return { hard: true, soft: false, reasons: ["Seat not found."] };
    const atTable = occupants.get(tableId) ?? new Set<string>();
    for (const other of apartFrom.get(guestId) ?? []) {
      if (atTable.has(other)) {
        hard = true;
        reasons.push("Must sit apart from a guest already at this table.");
        break;
      }
    }
    const targetTable = tables.find((t) => t.id === tableId);
    const targetOrder = targetTable ? (tableOrder.get(targetTable.label) ?? 0) : 0;
    const name = guestName.get(guestId) ?? "";
    // Baseline: any rule the engine already flags against this guest.
    for (const w of warnings) {
      if (w.guestAName === name || w.guestBName === name) {
        soft = true;
        reasons.push(w.message);
      }
    }
    for (const otherId of togetherWith.get(guestId) ?? []) {
      const otherTable = tableOfGuest.get(otherId);
      if (otherTable && targetTable && otherTable !== targetTable.label) {
        soft = true;
        reasons.push(`Must sit together with a guest at ${otherTable}.`);
      }
    }
    for (const rule of rules) {
      if (rule.kind === "prefer_near") {
        const otherId = rule.guestAId === guestId ? rule.guestBId : rule.guestBId === guestId ? rule.guestAId : null;
        if (!otherId) continue;
        const otherTable = tableOfGuest.get(otherId);
        if (otherTable) {
          const otherOrder = tableOrder.get(otherTable) ?? 0;
          if (Math.abs(otherOrder - targetOrder) > 1) {
            soft = true;
            reasons.push(`Prefers to sit near a guest at ${otherTable}.`);
          }
        }
      }
      if (rule.kind === "vip_near_stage" && rule.guestAId === guestId && targetOrder >= 2) {
        soft = true;
        reasons.push("VIP who should sit near the stage.");
      }
    }
    return { hard, soft, reasons };
  });
}

function mapRequest(r: Record<string, unknown>, guestName: string, seatLabel: string, tableLabel: string): HoldRequest {
  return {
    id: r.id as string,
    eventId: r.event_id as string,
    guestId: r.guest_id as string,
    guestName,
    seatId: r.seat_id as string,
    seatLabel,
    tableLabel,
    status: r.status as HoldRequest["status"],
    createdAt: r.created_at as string,
    decidedAt: (r.decided_at as string | null) ?? null,
    reason: (r.decision_reason as string | null) ?? null,
    partySize: 1,
  };
}

export async function createHoldRequest(guestId: string, seatId: string): Promise<HoldRequest> {
  const guest = await getGuestById(guestId);
  if (!guest) throw new BookingError("GUEST_NOT_FOUND", "Guest not found");
  if (guest.status === "DECLINED") {
    throw new BookingError("GUEST_DECLINED", "This guest declined the invitation");
  }
  if (guest.source === "general" && !guest.approved) {
    throw new BookingError("NOT_APPROVED", "The host hasn't approved this invitation yet");
  }
  const event = await getEvent(guest.eventId);
  if (!event) throw new BookingError("EVENT_NOT_FOUND", "Event not found");
  if (event.pickMode !== "approval") {
    throw new BookingError("SEAT_UNAVAILABLE", "This event takes seat picks instantly — no approval is needed.");
  }
  const db = await getDb();
  const seat = row<{ id: string; label: string; status: string; table_id: string; hold_expires_at: string | null }>(
    await db.prepare(`SELECT id, label, status, table_id, hold_expires_at FROM seats WHERE id = ? AND event_id = ?`).get(seatId, guest.eventId),
  );
  if (!seat) throw new BookingError("SEAT_UNAVAILABLE", "Seat not found");
  const now = nowIso();
  const free = seat.status === "FREE" || (seat.status === "HELD" && !!seat.hold_expires_at && seat.hold_expires_at <= now);
  if (!free) {
    throw new BookingError(
      seat.status === "HELD" ? "SEAT_HELD" : "SEAT_UNAVAILABLE",
      seat.status === "HELD"
        ? "That seat is held by another guest right now — it frees up if they don't confirm"
        : "That seat was just taken — please pick another",
    );
  }
  // Same eligibility guard as an instant hold (separated hall,
  // keep-apart, accessible hold-back): a request the approval path
  // would refuse must be refused at creation, not queued for the
  // host to approve into a refusal. (Before: keep-apart only.)
  await assertSeatEligible(db, {
    eventId: guest.eventId, guestId,
    guestSectionId: guest.sectionId,
    guestAccessRequest: guest.accessRequest,
    tableId: seat.table_id,
    sectionsOn: !!event.hallSections,
    audience: "guest",
    checkAccessible: !isNumbersFrozen(event),
  });
  // Tenant scope: the seat is event-bound above, but its table
  // pointer could name another event's table (corrupt/pre-composite
  // row) — that label must never reach this guest; blank instead.
  const table = row<{ label: string }>(await db.prepare(`SELECT label FROM tables WHERE id = ? AND event_id = ?`).get(seat.table_id, guest.eventId));
  const existing = row<{ id: string }>(
    await db.prepare(`SELECT id FROM seat_hold_requests WHERE event_id = ? AND guest_id = ? AND seat_id = ? AND status = 'pending'`).get(guest.eventId, guestId, seatId),
  );
  if (existing) {
    throw new BookingError("SEAT_HELD", "You already asked the host about this seat — it is still waiting for approval.");
  }
  // v2.8 Wave 2 (§c.3): the requested seat is SOFT-HELD while it
  // waits — nobody else can take it. A second guest asking for the
  // same seat is refused at once (SEAT_HELD), not queued behind the
  // first: the host decides one request per seat, and the second
  // guest picks another seat instead of waiting on a seat that is
  // already spoken for. (The seat row itself stays FREE — the
  // request is the hold, so an approval that finds the seat taken
  // by a host assign still fails cleanly, as v2.7 proved.)
  const spokenFor = row<{ id: string }>(
    await db.prepare(`SELECT id FROM seat_hold_requests WHERE event_id = ? AND seat_id = ? AND status = 'pending'`).get(guest.eventId, seatId),
  );
  if (spokenFor) {
    throw new BookingError("SEAT_HELD", "Another guest already asked the host about this seat — it is waiting for approval. Please pick another seat.");
  }
  const id = newId();
  await db.prepare(
    `INSERT INTO seat_hold_requests (id, event_id, guest_id, seat_id, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)`,
  ).run(id, guest.eventId, guestId, seatId, now);
  const created = mapRequest(
    { id, event_id: guest.eventId, guest_id: guestId, seat_id: seatId, status: "pending", created_at: now, decided_at: null, decision_reason: null },
    guest.name,
    seat.label,
    table?.label ?? "",
  );
  created.partySize = guest.partySize;
  // v2.8 Wave 2: auto-approve-clean (Settings, default OFF). A clean
  // pick — no hard AND no soft rule broken — is approved the moment
  // it arrives, so the guest sees an approved seat, not a queue.
  // Only flagged picks wait. The flag check uses evaluateSeatingRules
  // (via flagHoldRequest) plus the per-request rule read.
  if (event.autoApproveClean) {
    const flags = await flagHoldRequest(guest.eventId, guestId, seatId);
    if (!flags.hard && !flags.soft) {
      const decided = await decideHoldRequest(guest.eventId, id, true);
      return { ...decided.request, holdExpiresAt: decided.holdExpiresAt };
    }
  }
  return created;
}

/** Slice H: ONE joined query for any hold-request list. The old
 * shape was 1 + 3N (guest + seat + table per request, Promise.all
 * against the pg pool max 2), and listHoldRequestsForGuest loaded
 * EVERY request the event ever had to filter one guest in code —
 * so every guest invite open paid for the whole approval history.
 * Filtering now happens in SQL; names/labels ride the JOINs with
 * the same fallbacks as before.
 *
 * Tenant scoping (link-resends sibling class): explicit columns
 * only, and every JOIN is scoped to the request's own event — a
 * corrupt / pre-composite-FK row naming another event's guest or
 * seat surfaces only the fallbacks ("Removed guest", no labels),
 * never that event's name or seat/table labels. The JOINs stay
 * LEFT so the row itself remains visible: the host can still
 * deny it and the deadline sweep can still settle it. Bounded
 * oldest-first at HOLD_REQUEST_LIST_LIMIT (the seat-cap maximum;
 * pending requests cannot exceed the hall's seats, so the queue,
 * bulk decide and sweep see every live request — only decided
 * history beyond the bound is cut, and a sweep re-run settles
 * any remainder). */
const HOLD_REQUEST_LIST_LIMIT = 1000;

async function queryHoldRequests(
  where: string,
  params: unknown[],
  limit: number = HOLD_REQUEST_LIST_LIMIT,
): Promise<HoldRequest[]> {
  const found = rows<Record<string, unknown>>(
    await (await getDb())
      .prepare(
        `SELECT r.id, r.event_id, r.guest_id, r.seat_id, r.status,
                r.created_at, r.decided_at, r.decision_reason,
                g.name AS guest_name, g.party_size AS guest_party_size,
                s.label AS seat_label, t.label AS table_label
         FROM seat_hold_requests r
         LEFT JOIN guests g ON g.id = r.guest_id AND g.event_id = r.event_id
         LEFT JOIN seats s ON s.id = r.seat_id AND s.event_id = r.event_id
         LEFT JOIN tables t ON t.id = s.table_id AND t.event_id = r.event_id
         WHERE ${where} ORDER BY r.created_at, r.id LIMIT ?`,
      )
      .all(...params, limit),
  );
  return found.map((r) => ({
    ...mapRequest(
      r,
      (r.guest_name as string | null) ?? "Removed guest",
      (r.seat_label as string | null) ?? "",
      (r.table_label as string | null) ?? "",
    ),
    partySize: (r.guest_party_size as number | null) ?? 1,
  }));
}

export async function listHoldRequests(eventId: string, status?: "pending" | "approved" | "denied"): Promise<HoldRequest[]> {
  return status
    ? queryHoldRequests(`r.event_id = ? AND r.status = ?`, [eventId, status])
    : queryHoldRequests(`r.event_id = ?`, [eventId]);
}

export async function getHoldRequest(eventId: string, requestId: string): Promise<HoldRequest | undefined> {
  return (await queryHoldRequests(`r.event_id = ? AND r.id = ?`, [eventId, requestId], 1))[0];
}

/**
 * This guest's own requests only — pending ones plus the latest
 * decided one — for the invite GET. Never another guest's request:
 * the waiting guest sees their own wait, never the queue.
 */
export async function listHoldRequestsForGuest(eventId: string, guestId: string): Promise<HoldRequest[]> {
  const all = await queryHoldRequests(`r.event_id = ? AND r.guest_id = ?`, [eventId, guestId]);
  const pending = all.filter((r) => r.status === "pending");
  const decided = all
    .filter((r) => r.status !== "pending")
    .sort((a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? ""));
  return [...pending, ...decided.slice(0, 1)];
}

/**
 * Queue hygiene (§c.2) + full-team round, Phase 2, feature #3:
 * when the numbers deadline has passed, still-pending requests are
 * decided by the event's deadline disposition — never left waiting.
 *
 * - "decline" (default, today's behaviour): every pending request
 *   is auto-declined with the reason "numbers deadline passed" —
 *   the kitchen needs final numbers, and no request waits forever.
 * - "approve-clean": the pick is re-checked AT SWEEP TIME against
 *   the rules as they stand now (a rule added after the request
 *   still blocks it — the "clean" check never trusts request time).
 *   A pick that breaks no hard and no soft rule is approved with
 *   the real hold (the same decideHoldRequest the host uses, so a
 *   seat taken meanwhile, or a guest who declined meanwhile, ends
 *   denied with the reason instead of approved); a flagged pick is
 *   declined with the flag reason.
 *
 * Idempotent: only status='pending' rows are ever touched, so a
 * second run finds nothing and returns 0 — and a request the host
 * decided a moment before the sweep is left exactly as the host
 * decided it. One failed approval never blocks the other requests.
 * Returns how many pending requests this run settled (decline
 * disposition: rows this run itself declined — a row the host
 * decided in the race window is left standing and not counted;
 * the settled state is the sequential loop's either way).
 *
 * Lane A residuals: the decline disposition settles in ONE batched
 * UPDATE (declinePendingRequests) instead of decideHoldRequest's
 * 3 queries per request; approve-clean judges from ONE
 * flagHoldRequests batch + ONE guest-status read instead of
 * reloading the flag context and the full guest row per request,
 * with loadApprovalClashTracker preserving the sequential
 * in-sweep clash outcome. Approvals and flagged declines still go
 * through decideHoldRequest one by one, in pending order: holds
 * contend for seats, and interleaving their decided_at with the
 * approvals is the order the guest's latest-decided read observes.
 * A guest who declines after the status snapshot but before their
 * turn is still refused by holdSeat's DECLINED guard and ends
 * denied — only the reason text differs in that race.
 */
export async function sweepDeadlineRequests(eventId: string): Promise<number> {
  const event = await getEvent(eventId);
  if (!event || !isNumbersFrozen(event)) return 0;
  const pending = await listHoldRequests(eventId, "pending");
  if (pending.length === 0) return 0;
  if (event.deadlineDisposition !== "approve-clean") {
    return declinePendingRequests(eventId, pending, "numbers deadline passed");
  }
  // A guest who declined after asking must never be approved —
  // their pick is declined, not held. One tenant-scoped status
  // read for the whole queue (was: getGuestById's SELECT * per
  // request). A removed guest is absent here exactly as
  // getGuestById answered undefined: not declined, judged by flags.
  const guestIds = [...new Set(pending.map((r) => r.guestId))];
  const statusRows = rows<{ id: string; status: string }>(
    await (await getDb())
      .prepare(
        `SELECT id, status FROM guests
         WHERE event_id = ? AND id IN (${guestIds.map(() => "?").join(",")})`,
      )
      .all(eventId, ...guestIds),
  );
  const declinedGuests = new Set(
    statusRows.filter((r) => r.status === "DECLINED").map((r) => r.id),
  );
  const flags = await flagHoldRequests(eventId, pending);
  const clash = await loadApprovalClashTracker(eventId, pending);
  let swept = 0;
  for (let i = 0; i < pending.length; i++) {
    const req = pending[i];
    let settled = false;
    try {
      if (declinedGuests.has(req.guestId)) {
        await decideHoldRequest(eventId, req.id, false, "Guest declined the invitation");
      } else if (!flags[i].hard && !flags[i].soft && !clash.clashes(req)) {
        await decideHoldRequest(eventId, req.id, true);
        clash.noteApproved(req);
      } else {
        // A clash this sweep created is the sequential re-flag's
        // first reason; otherwise the batch flag's first reason.
        const why = clash.clashes(req)
          ? KEEP_APART_HARD_REASON
          : flags[i].reasons[0] ?? "numbers deadline passed";
        await decideHoldRequest(eventId, req.id, false, why);
      }
      settled = true;
    } catch {
      // decideHoldRequest throws only after the request is decided
      // — either the host decided it between the list above and
      // this decide (the host's decision stands), or the approve
      // attempt's hold failed and the request was already marked
      // denied with the reason. Re-read once: settled means no
      // longer pending. A still-pending row (decideHoldRequest
      // never throws before deciding) is not counted, so a re-run
      // retries it instead of claiming it.
      settled = (await getHoldRequest(eventId, req.id))?.status !== "pending";
    }
    if (settled) swept++;
  }
  return swept;
}

/**
 * Approve (performs the real hold) or deny a pending request.
 * Returns the decided request. An approval that finds the seat taken
 * marks the request denied with the reason instead of throwing —
 * the host sees why, and the guest's wait ends either way.
 * `reason` is the optional one-line reason the guest sees on a
 * decline (stored on the request; null = no reason given).
 */
export async function decideHoldRequest(
  eventId: string,
  requestId: string,
  approve: boolean,
  reason?: string | null,
): Promise<{ request: HoldRequest; holdExpiresAt?: string }> {
  const db = await getDb();
  // Explicit projection: status/guest/seat are all this decide
  // consumes, and all three are original table columns — naming
  // them adds no schema dependency (decision_reason, the
  // baseline-repair column, is written below as before, never
  // read here). Updates carry event_id too: the SELECT already
  // proved the row is this event's, so the predicate changes
  // nothing but keeps every write tenant-scoped in itself.
  const found = row<{ status: string; guest_id: string; seat_id: string }>(
    await db.prepare(`SELECT status, guest_id, seat_id FROM seat_hold_requests WHERE id = ? AND event_id = ?`).get(requestId, eventId),
  );
  if (!found) throw new BookingError("SEAT_UNAVAILABLE", "Seat-pick request not found.");
  if (found.status !== "pending") throw new BookingError("SEAT_UNAVAILABLE", "That request was already decided.");
  const decidedAt = nowIso();
  const cleanReason = reason?.trim() ? reason.trim().slice(0, 200) : null;
  if (!approve) {
    await db.prepare(`UPDATE seat_hold_requests SET status = 'denied', decided_at = ?, decision_reason = ? WHERE id = ? AND event_id = ?`).run(decidedAt, cleanReason, requestId, eventId);
    const req = (await getHoldRequest(eventId, requestId))!;
    return { request: req };
  }
  try {
    const held = await holdSeat(found.guest_id, found.seat_id);
    await db.prepare(`UPDATE seat_hold_requests SET status = 'approved', decided_at = ? WHERE id = ? AND event_id = ?`).run(decidedAt, requestId, eventId);
    const req = (await getHoldRequest(eventId, requestId))!;
    return { request: req, holdExpiresAt: held.holdExpiresAt };
  } catch (err) {
    const errReason = err instanceof Error ? err.message : "Seat unavailable";
    await db.prepare(`UPDATE seat_hold_requests SET status = 'denied', decided_at = ?, decision_reason = ? WHERE id = ? AND event_id = ?`).run(decidedAt, errReason, requestId, eventId);
    // The denial carries the reason in the thrown error — the route
    // answers 409 SEAT_UNAVAILABLE with it, so the host learns the
    // seat was taken meanwhile instead of seeing a silent denial.
    throw new BookingError("SEAT_UNAVAILABLE", errReason);
  }
}

/** Bulk decide lives in ./seat-pick-bulk.ts (lane A split: one
 * flag batch for the queue + in-bulk keep-apart clash tracking);
 * the guests index re-exports decideBulk from there. */
