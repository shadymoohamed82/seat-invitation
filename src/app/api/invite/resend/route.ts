import { NextRequest } from "next/server";
import { z } from "zod";
import { findGuestForResend, recordLinkResend } from "@/lib/guests";
import { checkRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";

const resendSchema = z
  .object({
    name: z.string().min(1).max(120),
    entryCode: z.string().min(1).max(20).optional(),
    phone: z.string().min(1).max(20).optional(),
    eventId: z.string().min(1).max(80).optional(),
  })
  .refine((v) => !!v.entryCode || (!!v.phone && !!v.eventId), {
    message: "Give your name and entry code, or your name, phone and event.",
  });

/**
 * POST /api/invite/resend — "resend my link", guest-initiated.
 * Name + entry code, or name + phone within one event. The link is
 * returned on screen to the guest who proved the code; the request
 * is recorded so the host can see it. Nothing is sent automatically.
 * A non-match answers the same 404 either way — a wrong name cannot
 * probe whether a code exists.
 */
export async function POST(req: NextRequest) {
  // authEvent (5/min), not booking (20/min): resend verifies a
  // credential (name + entry code) and, on success, returns the
  // guest's bearer invite link — it is credential guessing, in the
  // same class as host-secret / recovery-code use. Wave 4 live probe:
  // wrong name+code and right name+wrong code both 404 identically,
  // right name+right code 200s with the full /invite/<token> path.
  // Scope stays the global "resend" (not per-event): the entry-code
  // path carries no eventId before the lookup, so per-event scoping
  // would need body-parse-before-limit restructuring.
  const limited = await checkRateLimit(req, "authEvent", "resend");
  if (limited) return limited;
  const body = await parseBody(req, resendSchema);
  if (!body.ok) return body.response;
  try {
    const guest = await findGuestForResend({
      name: body.data.name,
      entryCode: body.data.entryCode,
      phone: body.data.phone,
      eventId: body.data.eventId,
    });
    if (!guest || !guest.token) {
      return errorResponse(
        "No invitation matches those details — check the name and entry code, or ask the host for your link.",
        404,
      );
    }
    const invitePath = await recordLinkResend(guest, body.data.entryCode ? "entry-code" : "phone");
    return json({ invitePath, guestName: guest.name });
  } catch (err) {
    return handleError(err);
  }
}
