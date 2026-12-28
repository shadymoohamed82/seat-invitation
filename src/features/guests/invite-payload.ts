import { getDeletedGuestByToken, getGuestByToken } from "./guests";
import {
  eventVersionWithRequests,
  getDeletedEventByToken,
  getEvent,
  publicEvent,
} from "@/lib/events";
import type { PublicEvent } from "@/lib/shared/event-row";
// Hall reads are seating-owned (row 5, 5D): feature callers route
// through the venues shim re-export (D-5-8, R3 — no new shim).
import { getVenue, listSeats, listTablesWithSeats } from "@/lib/venues";
import { sweepExpiredHolds } from "@/lib/booking";
import {
  resolveEffectiveIdentityForEvent,
} from "@/lib/event-identity-overrides";
import type { EffectiveOrganizerIdentity } from "@/lib/shared/organizer-identity-resolution";
import {
  listHoldRequests,
  listHoldRequestsForGuest,
  sweepDeadlineRequests,
  type HoldRequest,
} from "./seat-pick-requests";
import type { Guest, SeatView, TableWithSeats, Venue } from "@/lib/types";
import { sectionsForGuestPayload, tablesForGuest } from "@/lib/shared/hall-sections";

/**
 * S-22: the invite payload, built once and shared by the readers and
 * the writers. (Feature boundaries row 4 (4B), D-4-8: moved verbatim
 * from src/lib/invite-payload.ts into the guests feature — it is
 * guest-owned assembly. Check6: guests + seat-pick are direct
 * sibling imports (internal-module concept; the seat-pick shim is
 * deleted); events/venues/booking/organizer-identity still come
 * through their retained shims (R3).)
 *
 * The guest view (`GET /api/invite/[token]`) and the two actions that
 * change it (`POST /hold`, `POST /confirm`) used to build the same
 * payload in two places — or rather, the actions did not build it at
 * all: after every hold/confirm the client re-fetched the whole GET
 * payload (~78 kB raw) just to learn the one thing that changed.
 * Now the actions attach this payload to their response (`invite`)
 * and the client applies it instead of the follow-up GET: the
 * tap → card journey drops from 4 sequential round trips to 2.
 *
 * This is the GET handler's assembly moved verbatim — guest lookup,
 * tombstone 410s, sweeps, seats with the approval-mode soft-hold
 * overlay, this guest's hold requests only — so the action responses
 * and the GET can never drift apart. The GET route calls this too.
 */
export interface InvitePayload {
  guest: Guest;
  event: PublicEvent;
  venue: Venue | undefined;
  tables: TableWithSeats[];
  seats: SeatView[];
  holdRequests: HoldRequest[];
  /**
   * O5 (Phase 4, Direction 1+2): the event's EFFECTIVE organizer
   * identity, guest-safe (names + accent + mark kind — no logo
   * bytes, no contact, no account id). Null = no host line: no
   * profile, the profile switch off, the per-event hide, an
   * unclaimed event, or the demo. Resolved live at read time, so a
   * profile edit propagates to live links without re-sending.
   * The invitation and the entry card both read this one field,
   * and the flow's theme reads its accent (see useInviteFlow).
   */
  organizer: EffectiveOrganizerIdentity | null;
  /**
   * S-22: the poller fingerprint for this payload — the same triple
   * GET /api/invite/[token]/version returns, computed by the same
   * lib functions. The client syncs its poller refs from it, so the
   * next 3 s tick sees no change and does NOT re-fetch the hall the
   * action just delivered. Computed LAST, after the seats/tables, so
   * it describes the payload it rides with; the residual race (a
   * concurrent write landing between the two) self-heals — the next
   * tick sees the fingerprint move and re-fetches, exactly as today.
   */
  fingerprint: { version: string; guestStatus: string; requestsVersion: string };
}

export type InvitePayloadResult =
  | { kind: "ok"; payload: InvitePayload }
  | { kind: "deleted"; eventName: string }
  | { kind: "removed"; eventName: string; guestName: string }
  | { kind: "not-found" };

export async function loadInvitePayload(
  token: string,
): Promise<InvitePayloadResult> {
  const guest = await getGuestByToken(token);
  if (!guest || !guest.token) {
    // v2.4 (item 5): the host deleted the event — say so plainly
    // (410 + the event name) instead of a generic 404.
    const tombstone = await getDeletedEventByToken(token);
    if (tombstone) return { kind: "deleted", eventName: tombstone.eventName };
    // v2.5 (B): the host removed THIS guest — their link says so
    // (410), not "Something went wrong".
    const removed = await getDeletedGuestByToken(token);
    if (removed) {
      return {
        kind: "removed",
        eventName: removed.eventName,
        guestName: removed.guestName,
      };
    }
    return { kind: "not-found" };
  }
  const event = await getEvent(guest.eventId);
  if (!event) return { kind: "not-found" };
  await sweepExpiredHolds(event.id);
  // v2.8 Wave 2 (§c.2): requests still pending at the numbers
  // deadline are auto-declined here too, so a waiting guest learns
  // it on the next poll instead of waiting forever.
  await sweepDeadlineRequests(event.id);
  // v2.8 Wave 2 (§c.3): the requested seat is SOFT-HELD while it
  // waits — the map shows it as held (the existing held state, same
  // wording), so nobody else taps it. The seat row itself stays
  // FREE in the database (the request is the hold); this overlay is
  // presentation-only, in the guest view. heldByGuestId stays null
  // so the waiting guest's own "my held seats" count never mistakes
  // a soft hold for a real 5-minute hold.
  const seats = await listSeats(event.id);
  if (event.pickMode === "approval") {
    const softHeld = new Set(
      (await listHoldRequests(event.id, "pending")).map((r) => r.seatId),
    );
    for (const seat of seats) {
      if (seat.status === "FREE" && softHeld.has(seat.id)) {
        seat.status = "HELD";
      }
    }
  }
  // E11: a separated-halls guest sees ONLY their hall — its time,
  // gate and note, and its tables/seats. The other hall's details
  // never leave the server in this payload; an unassigned guest
  // sees neither hall until the host assigns them.
  const ownTables = tablesForGuest(await listTablesWithSeats(event.id), event.hallSections, guest.sectionId);
  const ownTableIds = new Set(ownTables.map((t) => t.id));
  // Waiting approval hides seat/code/QR — in the payload too, not
  // only on screen: an unapproved general-link guest's entry code
  // never leaves the server until the host confirms them. (Their
  // token stays: it is their own link, already in their hands.)
  const guestView =
    guest.source === "general" && !guest.approved
      ? { ...guest, entryCode: null }
      : guest;
  return {
    kind: "ok",
    payload: {
      guest: guestView,
      event: { ...publicEvent(event), hallSections: sectionsForGuestPayload(event.hallSections, guest.sectionId) },
      venue: await getVenue(event.venueId),
      tables: ownTables,
      seats: event.hallSections ? seats.filter((s) => ownTableIds.has(s.tableId)) : seats,
      // This guest's own seat requests only — pending + latest
      // decided — never another guest's. The waiting screen and the
      // denial copy read from this; the poller watches the requests
      // fingerprint (version route) to know when to re-fetch it.
      holdRequests: await listHoldRequestsForGuest(event.id, guest.id),
      // O5: the effective organizer identity for this event —
      // resolved live, so a profile edit reaches a live link on
      // the next load/poll without re-sending.
      organizer: await resolveEffectiveIdentityForEvent(event.id),
      // Fingerprint last: it must describe the payload above.
      // Slice H: both fingerprints from one aggregate statement.
      fingerprint: {
        ...(await eventVersionWithRequests(event.id)),
        guestStatus: guest.status,
      },
    },
  };
}
