import { NextRequest } from "next/server";
import { getDb, rows } from "@/lib/db";
import { getEvent, upgradeDoorPinIfLegacy, verifyDoorPin } from "@/features/events";
import { gateAccess, gateLinkLifetime } from "@/features/access";
import { getGuestByEntryCode, listGuests } from "@/features/guests";
import { enforceRateLimit, ERROR_CODES, errorResponse, handleError, json } from "@/lib/api";
import { enforceDoorReadRateLimit, requireDoorCredential } from "@/lib/door-credential";
import { searchNamesFolded } from "@/lib/shared/guest-filter";

/**
 * GET /api/checkin/guests?event=<id>[&q=...][&guestId=...]
 * (door credential + PIN in x-door-credential / x-door-pin headers)
 * — the door's guest lookup (v2.8 Wave 2, door tool).
 *
 * Read-only, event-scoped. Security A: the door credential
 * (x-door-credential header) is mandatory, PIN or no PIN — the rows
 * name real guests and the event id travels in public guest links.
 * When the event also has a door PIN, the PIN is required as an
 * additional factor. A PIN/credential from another event opens
 * nothing (both are per event).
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
  /**
   * Living Demo (migration 020): one of the demo's labelled
   * samples — the door badges the row, the search result and the
   * detail, and the scan result card. Read off the guest row, so a
   * pre-020 database reads false.
   */
  isSample: boolean;
  /**
   * Group name, when the host set one (full-team round, Phase 2,
   * door mode — design §3). Two guests sharing a name are told
   * apart by table + seat + party size first; the group ("Sara
   * from Finance, or Sara from Sales?") is the second distinguisher.
   */
  groupName: string | null;
}

export async function GET(req: NextRequest) {
  const eventId = req.nextUrl.searchParams.get("event");
  if (!eventId) {
    return errorResponse(
      "Pick an event first — the door list needs to know which event it is for.",
      400,
    );
  }
  const limited = await enforceDoorReadRateLimit(req, eventId, `checkin-guests:${eventId}`);
  if (limited) return limited;
  try {
    const event = await getEvent(eventId);
    if (!event) return errorResponse("Event not found", 404);
    // Security A: door credential mandatory, PIN or no PIN — the
    // event id (public-link visible) is not a credential.
    const credGate = await requireDoorCredential(req, eventId);
    if (credGate) return credGate;
    if (event.doorPin) {
      // Header only: a PIN in the URL lands in logs/history/
      // referers. The door client sends x-door-pin; ?pin= is
      // ignored and counts exactly like a missing PIN.
      const pin = req.headers.get("x-door-pin") ?? undefined;
      if (!(await verifyDoorPin(event.doorPin, pin))) {
        // S-8 / P2-1: a failed PIN spends the fail-closed `doorPin`
        // budget (10 wrong PINs/min per event + identity, shared
        // with still-outside). Only failures count — the door's 3 s
        // poll sends the correct PIN every tick, so legitimate
        // polling never touches this bucket and a real door team
        // cannot be locked out by polling. A missing PIN counts
        // exactly like a wrong one: both are attempts to pass the
        // gate without the credential.
        const pinLimited = await enforceRateLimit(req, "doorPin", `door-pin:${eventId}`);
        if (pinLimited) return pinLimited;
        return errorResponse(ERROR_CODES.WRONG_PIN.message, 403, "WRONG_PIN");
      }
      await upgradeDoorPinIfLegacy(eventId, event.doorPin, pin);
    }
    const accessGate = await gateAccess({ action: "guest_or_door", accountId: null, eventId });
    if (accessGate) return accessGate;
    const lifetimeGate = await gateLinkLifetime({ eventId: eventId, action: "door" });
    if (lifetimeGate) return lifetimeGate;
    // VIP = booked at a VIP table (the seat-colour language: a gold
    // crown marks VIP reserved). One query for the whole event.
    // Tenant scope: the table join is bound to the seat's event, so
    // a corrupt seat pointing at another event's VIP table never
    // crowns this event's guest.
    const db = await getDb();
    const vipGuestIds = new Set(
      rows<{ guest_id: string }>(
        await db
          .prepare(
            `SELECT DISTINCT b.guest_id AS guest_id
             FROM bookings b
             JOIN seats s ON s.id = b.seat_id
             JOIN tables t ON t.id = s.table_id AND t.event_id = s.event_id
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
      groupName: g.group ?? null,
      isSample: g.isSample,
    }));
    const guestId = req.nextUrl.searchParams.get("guestId");
    const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 200);
    if (guestId) {
      guests = guests.filter((g) => g.guestId === guestId);
    } else if (q) {
      // An entry code matches exactly (and only within this event —
      // another event's code is "unknown" here, never a leak).
      const byCode = await getGuestByEntryCode(q.toUpperCase());
      if (byCode && byCode.eventId === eventId) {
        guests = guests.filter((g) => g.guestId === byCode.id);
      } else {
        // Name-system: the one Arabic folding (فاطمه finds فاطمة),
        // with a one-edit fallback only when nothing matches
        // literally — the door human still picks the row; search
        // itself never checks anyone in.
        guests = searchNamesFolded(guests, q, (g) => g.guestName, { oneEdit: true });
      }
    }
    return json({ eventId, guests: guests.slice(0, 100) });
  } catch (err) {
    return handleError(err);
  }
}
