import { NextRequest } from "next/server";
import { checkRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { authorizeEvent } from "@/lib/auth-middleware";
import { getEvent } from "@/lib/events";
import { isDemoEvent } from "@/lib/host-auth";
import { resolveOrganizerProfileForEvent } from "@/lib/organizer-profiles";
import {
  eventIdentityOverrideInputSchema,
  getEventIdentityOverrides,
  resolveEffectiveIdentityForEvent,
  upsertEventIdentityOverrides,
} from "@/lib/event-identity-overrides";
import { resolveEffectiveIdentity } from "@/lib/event-identity";

/**
 * Per-event organizer-identity overrides (Phase 4, Direction 1+2,
 * step O5 — migration 019).
 *
 * GET /api/events/[id]/identity — the identity state for this
 * event's Settings section: whether the event is the demo, whether
 * it is claimed, the organizer's public profile (guest-safe: names
 * + accent + the logo bytes + hasLogo, never contact/defaults),
 * the stored override row (null = "use organizer default"), and
 * the EFFECTIVE identity (null = no host line renders). The logo
 * bytes ride the guest-safe shape because decision (b) puts the
 * public mark on the guest surfaces — a logo is a public mark,
 * not a secret. Host-only (the "settings" action: host or deputy,
 * the SettingsForm precedent). The demo answers isDemo with
 * everything else null — it never shows an organizer identity. An
 * unclaimed event answers claimed:false with everything else null
 * — identity is host-only, and register + claim is the
 * precondition (D4); the Settings section shows the claim path
 * from that, never a dead end and never controls that cannot work.
 *
 * PUT /api/events/[id]/identity — replace this event's overrides
 * (a PUT replaces the whole override; an omitted field reads as
 * NULL, i.e. "use organizer default"; a PUT of all-NULLs clears
 * the row). Host-only + CSRF (cookie-auth mutation, the profile
 * route precedent). The demo and unclaimed events refuse with 403
 * — there is no organizer to override there. 200 with the stored
 * override + the new effective identity. POST answers 405 with
 * the unified JSON shape (S-25).
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await checkRateLimit(req, "read", `identity:${id}`);
  if (limited) return limited;
  try {
    const auth = await authorizeEvent(req, id, "settings");
    if (!auth.ok) return auth.response;
    const event = await getEvent(id);
    if (!event) return errorResponse("Event not found", 404);
    if (isDemoEvent(id)) {
      return json({
        isDemo: true,
        claimed: false,
        profile: null,
        overrides: null,
        effective: null,
      });
    }
    if (event.ownerAccountId === null) {
      return json({
        isDemo: false,
        claimed: false,
        profile: null,
        overrides: null,
        effective: null,
      });
    }
    const profile = await resolveOrganizerProfileForEvent(id);
    const overrides = await getEventIdentityOverrides(id);
    return json({
      isDemo: false,
      claimed: true,
      profile,
      overrides,
      effective: profile ? resolveEffectiveIdentity(profile, overrides) : null,
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await checkRateLimit(req, "import", `identity:${id}`);
  if (limited) return limited;
  try {
    const auth = await authorizeEvent(req, id, "settings", { mutating: true });
    if (!auth.ok) return auth.response;
    const event = await getEvent(id);
    if (!event) return errorResponse("Event not found", 404);
    // The demo has no organizer and an unclaimed event has no
    // profile to override — there is nothing to store. The
    // Settings section never offers the save in those states; this
    // is the server backstop, not the UI.
    if (isDemoEvent(id) || event.ownerAccountId === null) {
      return errorResponse(
        "This event has no organizer yet — identity settings need a claimed event.",
        403,
        "FORBIDDEN",
      );
    }
    const body = await parseBody(req, eventIdentityOverrideInputSchema);
    if (!body.ok) return body.response;
    const { overrides } = await upsertEventIdentityOverrides(id, body.data);
    const effective = await resolveEffectiveIdentityForEvent(id);
    return json({ overrides, effective });
  } catch (err) {
    return handleError(err);
  }
}

/**
 * S-25: a POST here is a wrong-method call, not a missing route.
 * Next.js answers a missing handler with a bare 405 and an empty
 * body, which a client parsing JSON reads as a SyntaxError. Answer
 * the unified { error, code } shape instead.
 */
export async function POST() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
