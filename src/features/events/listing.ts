/**
 * Scoped event listing (feature boundaries row 5, slice 5C; plan
 * E5, Group C remainder) — extracted from the events hub
 * (events.ts) inside the feature, behind the public index.
 *
 * The unscoped core (listEvents + listEventsWhere) already lives
 * shared-internal in shared/event-listing.ts (5B, D-FB4: listEvents
 * is OMITTED from the events index — it returns every event, the
 * P0-1 leak). Only the scoped listVisibleEvents is public API;
 * this module is its home and calls listEventsWhere from shared.
 *
 * Server-only: the shared core imports the database — client
 * components must never import the feature index (1d lesson).
 */
import { DEMO_EVENT_ID } from "@/lib/host-auth";
import { listEventsWhere } from "@/lib/shared/event-listing";
import type { PublicEvent } from "@/lib/shared/event-row";

/**
 * The SCOPED listing — the only listing the public API route serves
 * (P0-1, Wave 5). The old listEvents() returned EVERY event to
 * anyone; live /api/events exposed the demo + Shady's event + 2
 * foreign events. The rule, decided here and enforced in SQL (not
 * filtered in code after the fact, so a row outside the scope never
 * leaves the database):
 *
 *   - anonymous (accountId null): the DEMO event only. The demo is
 *     the product's front door — every visitor may explore it (v2.2)
 *     — and it is the only event a stranger may discover.
 *   - a signed-in account: the demo PLUS the events it owns
 *     (events.owner_account_id = account id). Never anyone else's.
 *   - a secret-link event owned by nobody is visible to NO ONE in
 *     this list. A host secret (?host=) is NOT accepted here at all:
 *     it opens its own event through its own route, never by
 *     expanding this list — a forwarded secret must not become a
 *     way to enumerate other events.
 *
 * listEvents() (shared/event-listing.ts, D-FB4: omitted from the
 * public index) stays unscoped for trusted server-side callers
 * only (the home page, which renders just the demo out of it, and
 * the door picker) — the public route must never call it.
 */
export async function listVisibleEvents(
  accountId: string | null,
): Promise<(PublicEvent & { guestCount: number })[]> {
  if (accountId) {
    return listEventsWhere(`WHERE id = ? OR owner_account_id = ?`, [
      DEMO_EVENT_ID,
      accountId,
    ]);
  }
  return listEventsWhere(`WHERE id = ?`, [DEMO_EVENT_ID]);
}
