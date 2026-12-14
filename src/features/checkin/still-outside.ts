/**
 * Still-outside + check-in method reporting (row 6 split from
 * checkin.ts). Moved verbatim; behaviour unchanged.
 */
import { getDb, row, rows } from "@/lib/db";
import type { CheckInMethod } from "@/lib/types";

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
