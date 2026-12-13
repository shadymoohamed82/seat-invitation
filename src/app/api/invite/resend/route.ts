import { NextRequest } from "next/server";
import crypto from "node:crypto";
import { z } from "@/lib/zod";
import { findGuestForResend, recordLinkResend } from "@/features/guests";
import { gateAccess } from "@/features/access";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";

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
 *
 * Two-tier rate limiting (S-9 / P2-2): the old code had ONE global
 * `authEvent` bucket per IP for every event, so one office NAT (or
 * one bad actor hammering resend) starved every other guest behind
 * that IP. Now:
 * - Tier 1, pre-lookup: the same `authEvent` preset (5/min,
 *   fail-closed) still gates the lookup — but scoped per credential
 *   (SHA-256 of the normalised entry code, or of event + phone on
 *   the phone path), so guessing one code cannot starve another
 *   code or another event. The body is parsed FIRST to get the
 *   scope: bounded (the Next.js default body limit applies and
 *   parseBody rejects bad JSON), and the credential check itself
 *   still runs after the limit — the limit still protects the
 *   lookup. Raw codes/phones never land in a rate-limit key, only
 *   their hashes.
 * - Tier 2, post-lookup: after a successful lookup the per-event
 *   `resendEvent` preset (10/min per event + identity) caps
 *   successful resends, so one event's rush cannot starve
 *   another's. A resend storm against one event stops at that
 *   event's bucket.
 */
export async function POST(req: NextRequest) {
  const body = await parseBody(req, resendSchema);
  if (!body.ok) return body.response;
  // Tier 1 — abuse backstop, scoped per credential (see above).
  // The entry code is normalised exactly as the lookup normalises
  // it (trim + upper-case), so "qw-xr95-pp" and "QW-XR95-PP" share
  // one bucket — they are the same credential.
  const scope = body.data.entryCode
    ? `resend:code:${crypto
        .createHash("sha256")
        .update(body.data.entryCode.trim().toUpperCase(), "utf8")
        .digest("hex")}`
    : `resend:phone:${body.data.eventId}:${crypto
        .createHash("sha256")
        .update(body.data.phone!.trim(), "utf8")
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
    const invitePath = await recordLinkResend(guest, body.data.entryCode ? "entry-code" : "phone");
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
