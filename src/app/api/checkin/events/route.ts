import { NextRequest } from "next/server";
import { getEvent, listVisibleEvents, publicEvent } from "@/features/events";
import { listGuests } from "@/features/guests";
import { resolveAccountSession } from "@/lib/auth-middleware";
import { isAccessBlocked } from "@/features/access";
import { enforceRateLimit, handleError, json } from "@/lib/api";
import { DEMO_EVENT_ID, isDemoEvent } from "@/lib/host-auth";
import { verifyDoorCredential, DOOR_CREDENTIAL_HEADER } from "@/lib/door-credential";
import { getEventOwnerAccountId } from "@/lib/host-accounts";

/**
 * GET /api/checkin/events — the events a bare /checkin or /door page
 * offers to pick from BEFORE any scan (P0-2 guard, API side).
 *
 * THE RULE (Wave 5 follow-up to P0-1, same principle, same source of
 * truth — listVisibleEvents in events.ts, scoped in SQL so a row
 * outside the scope never leaves the database):
 *
 *   - Bare request, no session: the DEMO event only (when upcoming).
 *     The demo is the product's public front door (v2.2) and the
 *     only event a stranger may discover.
 *   - Bare request, signed-in account: the demo PLUS the events that
 *     account owns. Never anyone else's, never an unowned
 *     secret-link event.
 *   - A host secret (?host=) is deliberately NOT read here — exactly
 *     as in GET /api/events (P0-1): a secret link opens its own
 *     event through its own route and must never expand this list.
 *   - A dead session token resolves to null, i.e. anonymous — the
 *     caller still gets the demo (200), never an error.
 *
 *   - ?event=<id> returns that ONE event only to a caller holding
 *     the event's door credential (x-door-credential header), the
 *     owning account session, or for the demo. SECURITY A: the id
 *     is NOT the credential — it travels in public/general guest
 *     links, so id-only access handed every public-link guest the
 *     door. Anyone else gets the same empty list as an unknown id
 *     (200, never confirm or deny).
 *
 *   - Past events are never listed, in either mode: the door is for
 *     tonight, not last year.
 *
 * What the page gets per event is unchanged (id, name, date,
 * doorPinSet — a boolean, never the PIN — guestCount), so the
 * door picker in DoorView works exactly as before; it
 * only ever see the scoped list now. The PIN flow is untouched: a
 * scan without an event scope is still refused by the page, and the
 * scan endpoint keeps working offline exactly as before.
 */
export async function GET(req: NextRequest) {
  const limited = await enforceRateLimit(req, "read", "checkin-events");
  if (limited) return limited;
  try {
    const now = Date.now();
    const shape = (
      e: { id: string; name: string; date: string; doorPinSet: boolean },
      guestCount: number,
      mine: boolean,
    ) => ({
      id: e.id,
      name: e.name,
      date: e.date,
      doorPinSet: e.doorPinSet,
      guestCount,
      // Atlas W3-01: the bare door offers only the signed-in host's
      // OWN events. The scoped list is demo + own, so a non-demo row
      // with a session is own by construction; the demo and every
      // anonymous row are mine=false and never listed at the door.
      mine,
    });

    // Event-scoped request: the host's door link. One id in, at most
    // that one event out — never a list, never an error for an id
    // the caller does not hold.
    const eventId = req.nextUrl.searchParams.get("event");
    if (eventId) {
      const event = await getEvent(eventId);
      if (!event || new Date(event.date).getTime() < now) {
        return json({ events: [] });
      }
      // Access slice 1: a draft has no door to pick — answer the
      // same empty list as an unknown id (never confirm or deny).
      if (await isAccessBlocked({ action: "guest_or_door", accountId: null, eventId })) {
        return json({ events: [] });
      }
      // Security A: door credential, owner session, or demo only.
      if (!isDemoEvent(eventId)) {
        const cred = req.headers.get(DOOR_CREDENTIAL_HEADER);
        const session = await resolveAccountSession(req);
        const owner = session ? await getEventOwnerAccountId(eventId) : null;
        const isOwner = !!session && owner !== null && owner === session.account.id;
        if (!isOwner && !(await verifyDoorCredential(eventId, cred))) {
          return json({ events: [] });
        }
      }
      const pub = publicEvent(event);
      return json({ events: [shape(pub, (await listGuests(event.id)).length, false)] });
    }

    // Bare request: the P0-1 scoped listing, upcoming only.
    const session = await resolveAccountSession(req);
    const visible = (await listVisibleEvents(session?.account.id ?? null))
      .filter((e) => new Date(e.date).getTime() >= now);
    const events = [];
    for (const e of visible) {
      if (await isAccessBlocked({ action: "guest_or_door", accountId: null, eventId: e.id })) continue;
      events.push(shape(e, e.guestCount, !!session && e.id !== DEMO_EVENT_ID));
    }
    return json({ events });
  } catch (err) {
    return handleError(err);
  }
}
