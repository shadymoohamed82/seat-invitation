/**
 * The approval queue's pending general-link guests (lane A,
 * 2026-12-25). The approvals GET used to call listGuests — every
 * guest row of the event, every booking, every check-in — and
 * filter `source === "general" && !approved` in JS, so a 1,000-guest
 * event paid the whole table on every queue load to show the handful
 * still waiting. This reads only the pending rows: the predicate is
 * in SQL, and the seat/check-in enrichment is scoped to those ids.
 *
 * Shape and order are listGuests' exactly (GuestView, group-first
 * bilingual sort, seats, first check-in method) — the route and its
 * viewer redaction cannot tell the difference. DECLINED guests are
 * excluded: a "can't make it" needs no approval and must not sit
 * in the queue (legacy rows born approved=0 before the
 * instant-default fix included).
 *
 * SELECT * on the guest rows is deliberate (guest-map precedent):
 * mapGuest derives credentials from token/entry_code/pepper columns
 * and reads columns a pre-migration database may not have yet
 * (is_vip, is_sample, …) — SELECT * omits absent columns where an
 * explicit list would throw. The win here is rows, not columns:
 * only pending rows cross the wire. Tenant scope is the event_id
 * predicate on every query, plus the same both-sides joins
 * listGuests uses for bookings.
 */
import { getDb, rows } from "@/lib/db";
import type { GuestView } from "@/lib/types";
import { mapGuest } from "./guest-map";

type SeatTag = GuestView["seats"][number];

function sortLikeListGuests<T extends { name: string; group: string | null }>(guests: T[]): T[] {
  // Same ordering as listGuests (guests.ts): groups first in
  // first-seen order, ungrouped last, bilingual collator within.
  const collator = new Intl.Collator(["ar", "en"], { sensitivity: "base" });
  const groupOrder = new Map<string, number>();
  for (const g of guests) {
    const key = g.group ?? "";
    if (!groupOrder.has(key)) groupOrder.set(key, groupOrder.size);
  }
  return guests.sort((a, b) => {
    const ga = groupOrder.get(a.group ?? "") ?? 0;
    const gb = groupOrder.get(b.group ?? "") ?? 0;
    const ra = a.group ? ga : Number.MAX_SAFE_INTEGER;
    const rb = b.group ? gb : Number.MAX_SAFE_INTEGER;
    if (ra !== rb) return ra - rb;
    return collator.compare(a.name, b.name);
  });
}

async function seatsByGuest(
  eventId: string,
  guestIds: string[],
): Promise<Map<string, SeatTag[]>> {
  const db = await getDb();
  const marks = guestIds.map(() => "?").join(",");
  const bookings = rows<Record<string, unknown>>(
    await db
      .prepare(
        `SELECT b.guest_id, t.label AS table_label, t.kind AS table_kind, s.label AS seat_label
         FROM bookings b
         JOIN seats s ON s.id = b.seat_id
         JOIN guests g ON g.id = b.guest_id AND g.event_id = s.event_id
         JOIN tables t ON t.id = s.table_id AND t.event_id = s.event_id
         WHERE s.event_id = ? AND b.guest_id IN (${marks})`,
      )
      .all(eventId, ...guestIds),
  );
  const byGuest = new Map<string, SeatTag[]>();
  for (const b of bookings) {
    const kind = b.table_kind as string;
    const list = byGuest.get(b.guest_id as string) ?? [];
    list.push({
      tableLabel: b.table_label as string,
      tableKind:
        kind === "row" || kind === "long" || kind === "square" || kind === "oval"
          ? kind
          : "round",
      seatLabel: b.seat_label as string,
    });
    byGuest.set(b.guest_id as string, list);
  }
  return byGuest;
}

async function checkinMethodByGuest(
  guestIds: string[],
): Promise<Map<string, string>> {
  const db = await getDb();
  const marks = guestIds.map(() => "?").join(",");
  const methodByGuest = new Map<string, string>();
  try {
    const methodRows = rows<{ guest_id: string; method: string | null }>(
      await db
        .prepare(
          `SELECT ce.guest_id, ce.method FROM checkin_events ce
           WHERE ce.guest_id IN (${marks}) AND ce.method IS NOT NULL
           ORDER BY ce.received_at ASC, ce.id ASC`,
        )
        .all(...guestIds),
    );
    for (const r of methodRows) {
      if (!methodByGuest.has(r.guest_id) && r.method) {
        methodByGuest.set(r.guest_id, r.method);
      }
    }
  } catch {
    // Pre-013 database: no method column — unknown, not guessed
    // (the listGuests precedent).
  }
  return methodByGuest;
}

export async function listPendingGeneralGuests(eventId: string): Promise<GuestView[]> {
  const db = await getDb();
  const guests = sortLikeListGuests(
    rows<Record<string, unknown>>(
      await db
        .prepare(
          `SELECT * FROM guests
           WHERE event_id = ? AND source = 'general' AND approved = 0
             AND status != 'DECLINED'
           ORDER BY created_at`,
        )
        .all(eventId),
    ).map(mapGuest),
  );
  if (guests.length === 0) return [];
  const guestIds = guests.map((g) => g.id);
  const byGuest = await seatsByGuest(eventId, guestIds);
  const methodByGuest = await checkinMethodByGuest(guestIds);
  return guests.map((g) => ({
    ...g,
    seats: byGuest.get(g.id) ?? [],
    checkinMethod: (methodByGuest.get(g.id) as GuestView["checkinMethod"]) ?? null,
  }));
}
