import { NextRequest } from "next/server";
import crypto from "node:crypto";
import { inviteResendBodySchema as resendSchema } from "@/lib/shared/api-schemas/invite";
import { findGuestForResend, recordLinkResend } from "@/features/guests";
import { gateAccess } from "@/features/access";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";


/**
 * POST /api/invite/resend — "resend my link", guest-initiated.
 * Two proofs, two outcomes — they are NOT the same trust class:
 * - Name + entry code: the code is a secret credential, so the
 *   link is returned on screen to the guest who proved it. A
 *   non-match answers the same 404 either way — a wrong name
 *   cannot probe whether a code exists.
 * - Name + phone within one event: name, phone and event id are
 *   identifiers, not secrets (the event id rides the general
 *   link; a guest's number is known to family and colleagues).
 *   Returning the bearer link here handed any of those people
 *   the guest's full invitation in one unauthenticated request.
 *   So the phone path NEVER returns the link (or the guest's
 *   name): a match only records the request for the host, who
 *   resends the link themselves, and match / no-match /
 *   cross-event / ambiguous all answer the identical neutral
 *   200 — no token disclosure and no membership oracle.
 * Nothing is sent automatically on either path, ever.
 *
 * Rate limiting, three tiers (all fail-closed presets):
 * - Tier 0, aggregate per identity: `booking` (20/min) on a
 *   route-wide scope. Tier 1 alone is scoped per GUESSED
 *   credential, so trying each entry code once got a fresh
 *   bucket per guess — unbounded online guessing of a ~29.7-bit
 *   code against a known name, and unbounded phone-path scans
 *   (each loads the event's phone-bearing guests). The aggregate
 *   cap bounds distinct guesses and scan cost per identity
 *   while staying far above real recovery traffic (the two-
 *   events-one-NAT case below spends 10/min).
 * - Tier 1, pre-lookup: `authEvent` (5/min) scoped per credential
 *   (SHA-256 of the normalised entry code, or of event + phone),
 *   so hammering one credential cannot starve another. The body
 *   is parsed FIRST to get the scope: bounded (parseBody caps
 *   and rejects bad JSON, and a malformed body spends no
 *   budget), and the credential check still runs after the
 *   limits — the limits still protect the lookup. Raw
 *   codes/phones never land in a rate-limit key, only hashes.
 * - Tier 2, post-lookup: `resendEvent` (10/min per event +
 *   identity) caps successful resends / recorded phone requests,
 *   so one event's rush (or record-spam) cannot starve another's.
 */
export async function POST(req: NextRequest) {
  const body = await parseBody(req, resendSchema);
  if (!body.ok) return body.response;
  // Tier 0 — aggregate per-identity cap (see above).
  const aggregateLimited = await enforceRateLimit(req, "booking", "resend:all");
  if (aggregateLimited) return aggregateLimited;
  // Tier 1 — per-credential cap. The entry code is normalised
  // exactly as the lookup normalises it (trim + upper-case, via
  // the schema transform), so "qw-xr95-pp" and "QW-XR95-PP"
  // share one bucket — they are the same credential.
  const scope = body.data.entryCode
    ? `resend:code:${crypto
        .createHash("sha256")
        .update(body.data.entryCode, "utf8")
        .digest("hex")}`
    : `resend:phone:${body.data.eventId}:${crypto
        .createHash("sha256")
        .update(body.data.phone!, "utf8")
        .digest("hex")}`;
  const limited = await enforceRateLimit(req, "authEvent", scope);
  if (limited) return limited;
  try {
    const guest = await findGuestForResend({
      name: body.data.name,
      entryCode: body.data.entryCode,
      phone: body.data.phone,
      eventId: body.data.eventId,
    });
    if (!body.data.entryCode) {
      // Phone path: record-only, neutral answer (see above). A
      // match on a not-yet-published / cancelled event records
      // nothing — the draft stays inert — but answers the same
      // neutral 200, so the gate is not an oracle either. The
      // one distinguishable answer left is tier-2's 429, which
      // needs ten recorded matches from this identity + event
      // inside a minute before it can tell a caller anything.
      if (guest?.token) {
        const accessGate = await gateAccess({ action: "guest_or_door", accountId: null, eventId: guest.eventId });
        if (!accessGate) {
          const eventLimited = await enforceRateLimit(
            req,
            "resendEvent",
            `resend:event:${guest.eventId}`,
          );
          if (eventLimited) return eventLimited;
          // recordLinkResend returns null for the phone proof by
          // construction — the bearer path never exists here.
          await recordLinkResend(guest, "phone");
        }
      }
      return json({ requestReceived: true });
    }
    if (!guest || !guest.token) {
      return errorResponse(
        "No invitation matches those details — check the name and entry code, or ask the host for your link.",
        404,
      );
    }
    // Access slice 1: a draft's link does not resend — inert
    // until publish, same neutral refusal as the link itself.
    const accessGate = await gateAccess({ action: "guest_or_door", accountId: null, eventId: guest.eventId });
    if (accessGate) return accessGate;
    // Tier 2 — per-event cap on successful resends (see above).
    const eventLimited = await enforceRateLimit(
      req,
      "resendEvent",
      `resend:event:${guest.eventId}`,
    );
    if (eventLimited) return eventLimited;
    const invitePath = await recordLinkResend(guest, "entry-code");
    // Null = the link was revoked/rotated (or the guest removed)
    // between lookup and recording: answer the same neutral
    // no-match, never a stale or fresh path the caller did not
    // prove. The request stays recorded for the host.
    if (!invitePath) {
      return errorResponse(
        "No invitation matches those details — check the name and entry code, or ask the host for your link.",
        404,
      );
    }
    return json({ invitePath, guestName: guest.name });
  } catch (err) {
    return handleError(err);
  }
}

/**
 * S-25: a GET here is a wrong-method call, not a missing route.
 * Next.js answers a missing handler with a bare 405 and an empty
 * body, which a client parsing JSON reads as a SyntaxError. Answer
 * the unified { error, code } shape instead.
 */
export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
