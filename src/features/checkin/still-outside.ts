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
   * g.is_sample on the row (migration 020; the named-column
   * select below replaced the g-star select in maturity slice B, so
   * token/entry_code/phone/answers/note no longer cross
   * DB->app on every 3 s door poll).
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
  // Hardening slice A: this is the door's 3 s poll. It used to run
  // FIVE sequential statements (VIP ids, approved list, pending
  // list, expected sum, recent sum) — five round trips queueing on
  // a 2-client pool while scans wait. Now TWO: one guest scan
  // carrying the VIP flag as a derived-table join and both approval states
  // (split in code), one aggregate carrying both sums. Same rows,
  // same order (ORDER BY name; the split preserves it per list),
  // same numbers — the CASEs keep each sum's original filter.
  // VIP = booked at a VIP table — the same definition as the
  // guest lookup (src/app/api/checkin/guests/route.ts).
  // Tenant scope: the seat/table joins are bound to this event, so
  // a corrupt/pre-composite-FK booking naming another event's seat
  // or table reads as no seat/table (null labels, no VIP crown)
  // instead of leaking that event's labels to this door; the guest
  // row itself stays visible.
  // C#10: the list is APPROVED guests only. An unapproved
  // general-link guest used to appear here while `expected`
  // excluded them — so `arrived` (expected − outside) understated
  // reality by their party size and the door let them in anyway.
  // Now they live in `pendingApproval`: visible to the host as
  // waiting, counted nowhere.
  const guestRows = rows<Record<string, unknown>>(
    await db
      .prepare(
        `SELECT g.id, g.name, g.status, g.party_size, g.approved,
           g.is_sample, g.meal, g.access_request, g.group_name,
           t.label AS table_label, s.label AS seat_label,
           vip.guest_id AS vip_guest_id
         FROM guests g
         LEFT JOIN bookings b ON b.guest_id = g.id
         LEFT JOIN seats s ON s.id = b.seat_id AND s.event_id = g.event_id
         LEFT JOIN tables t ON t.id = s.table_id AND t.event_id = s.event_id
         LEFT JOIN (
           SELECT DISTINCT vb.guest_id AS guest_id
           FROM bookings vb
           JOIN seats vs ON vs.id = vb.seat_id
           JOIN tables vt ON vt.id = vs.table_id AND vt.event_id = vs.event_id
           WHERE vs.event_id = ? AND vt.vip = 1
         ) vip ON vip.guest_id = g.id
         WHERE g.event_id = ? AND g.status IN ('INVITED', 'CONFIRMED')
         ORDER BY g.name`,
      )
      .all(eventId, eventId),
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
          vip: g.vip_guest_id !== null && g.vip_guest_id !== undefined,
          groupName: (g.group_name as string | null) ?? null,
        });
      }
    }
    return [...seen.values()];
  };
  const list = toList(guestRows.filter((g) => g.approved === 1));
  const pendingApproval = toList(guestRows.filter((g) => g.approved === 0));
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
  const recentFrom = new Date(Date.now() - 10 * 60_000).toISOString();
  const sums = row<{ expected: number; arrived_recent: number }>(
    await db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN status != 'DECLINED' THEN party_size END), 0) AS expected,
           COALESCE(SUM(CASE WHEN checked_in_at IS NOT NULL AND checked_in_at >= ? THEN party_size END), 0) AS arrived_recent
         FROM guests WHERE event_id = ? AND approved = 1`,
      )
      .get(recentFrom, eventId),
  );
  const expected = sums?.expected ?? 0;
  const arrived = Math.max(0, expected - outsidePeople);
  const arrivedRecent = sums?.arrived_recent ?? 0;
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
