import { NextRequest } from "next/server";
import { getDb, rows } from "@/lib/db";
import { doorPinMatches, getEvent } from "@/lib/events";
import { getGuestByEntryCode, listGuests } from "@/lib/guests";
import { checkRateLimit, errorResponse, handleError, json } from "@/lib/api";

/**
 * GET /api/checkin/guests?event=<id>[&pin=...][&q=...][&guestId=...]
 * — the door's guest lookup (v2.8 Wave 2, door tool).
 *
 * Read-only, event-scoped, PIN-gated exactly like still-outside: when
 * the event has a door PIN, the PIN is required — the rows name real
 * guests, so they are not public without the door's own credential.
 * A PIN from another event opens nothing (doorPinMatches is per event).
 *
 * The door needs more than the still-outside list for search + guest
 * detail: meal, access flag, VIP (booked at a VIP table), party size,
 * status (including DECLINED — shown only when searched, never in the
 * still-outside list) and entry time if arrived.
 *
 * What NEVER leaves here: invite tokens, entry codes, phones. A search
 * by entry code matches server-side and returns the guest row without
 * the code — the code is the guest's credential, not a lookup key to
 * hand back.
 */
export interface DoorGuestRow {
  guestId: string;
  guestName: string;
  tableLabel: string | null;
  seatLabel: string | null;
  partySize: number;
  status: string;
  meal: string | null;
  accessRequest: "entrance" | "step-free" | null;
  vip: boolean;
  checkedInAt: string | null;
}

export async function GET(req: NextRequest) {
  const eventId = req.nextUrl.searchParams.get("event");
  if (!eventId) {
    return errorResponse(
      "Pick an event first — the door list needs to know which event it is for.",
      400,
    );
  }
  const limited = await checkRateLimit(req, "read", `checkin-guests:${eventId}`);
  if (limited) return limited;
  try {
    const event = await getEvent(eventId);
    if (!event) return errorResponse("Event not found", 404);
    if (event.doorPin) {
      const pin = req.nextUrl.searchParams.get("pin") ?? undefined;
      if (!doorPinMatches(event.doorPin, pin)) {
        return json(
          { ok: false, error: "WRONG_PIN", message: "Wrong door PIN" },
          403,
        );
      }
    }
    // VIP = booked at a VIP table (the seat-colour language: a gold
    // crown marks VIP reserved). One query for the whole event.
    const db = await getDb();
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
    let guests: DoorGuestRow[] = (await listGuests(eventId)).map((g) => ({
      guestId: g.id,
      guestName: g.name,
      tableLabel: g.seats[0]?.tableLabel ?? null,
      seatLabel: g.seats[0]?.seatLabel ?? null,
      partySize: g.partySize,
      status: g.status,
      meal: g.meal,
      accessRequest: g.accessRequest,
      vip: vipGuestIds.has(g.id),
      checkedInAt: g.checkedInAt,
    }));
    const guestId = req.nextUrl.searchParams.get("guestId");
    const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
    if (guestId) {
      guests = guests.filter((g) => g.guestId === guestId);
    } else if (q) {
      // An entry code matches exactly (and only within this event —
      // another event's code is "unknown" here, never a leak).
      const byCode = await getGuestByEntryCode(q.toUpperCase());
      if (byCode && byCode.eventId === eventId) {
        guests = guests.filter((g) => g.guestId === byCode.id);
      } else {
        const needle = q.toLocaleLowerCase();
        guests = guests.filter((g) =>
          g.guestName.toLocaleLowerCase().includes(needle),
        );
      }
    }
    return json({ eventId, guests: guests.slice(0, 100) });
  } catch (err) {
    return handleError(err);
  }
}
