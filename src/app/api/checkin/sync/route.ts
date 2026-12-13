import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { syncCheckIns } from "@/lib/checkin";
import { recordWalkIn } from "@/features/door-rush";
import { enforceRateLimit, ERROR_CODES, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { entryCodeSchema, idSchema, isRealDateTime } from "@/lib/sanitize";
import { doorPinMatches, getEvent } from "@/features/events";
import { getGuestByEntryCode, getGuestById } from "@/features/guests";
import { isAccessBlocked } from "@/features/access";

const syncSchema = z.object({
  events: z
    .array(
      z
        .object({
          operationId: idSchema,
          // A scan / typed-code entry carries the code; a manual
          // entry (offline outbox, design §4) carries the guest id
          // instead — the code never rests on the door device. The
          // refine below enforces exactly one of the two.
          code: entryCodeSchema.optional(),
          guestId: idSchema.optional(),
          // How the guest entered (design §5). Manual entries carry
          // 'manual-name' / 'manual-host-confirmed'; scans 'qr';
          // typed codes 'typed-code'.
          method: z
            .enum(["qr", "typed-code", "manual-name", "manual-host-confirmed"])
            .optional(),
          scannedAt: z.string().refine(isRealDateTime, {
            message: "scannedAt must be a valid date-time",
          }),
          deviceLabel: z.string().max(80).optional(),
          // The outbox carries the event scope with the scan (v1.4) —
          // a queued scan from one event's door stays scoped to it.
          eventId: idSchema.optional(),
          // v2.5 (B): the door PIN rides with the queued scan.
          pin: z.string().max(20).optional(),
          // Wave 4 Slice 4: offline walk-in entry (name + party).
          walkin: z.object({
            name: z.string().trim().min(1).max(120),
            partySize: z.number().int().min(1).max(20),
          }).optional(),
        })
        .refine((v) => [v.code, v.guestId, v.walkin].filter(Boolean).length === 1, {
          message: "An outbox entry needs exactly one of code, guestId or walkin",
        })
        .refine((v) => (!v.guestId && !v.walkin) || !!v.eventId, {
          message: "A manual outbox entry needs its event scope",
        }),
    )
    .min(1)
    .max(200),
});

export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, "checkin", "checkin-sync");
  if (limited) return limited;
  const body = await parseBody(req, syncSchema);
  if (!body.ok) return body.response;
  try {
    // Door PIN (v2.5, B): same check as the single-scan route — a
    // queued scan for a PIN-protected event without the right PIN is
    // rejected outright, never checked in.
    //
    // X5 follow-up (Q2): a failed PIN here ALSO spends the S-8
    // `doorPin` budget (10/min, fail-closed, scope
    // `door-pin:<eventId>`), exactly once per failed request, on the
    // first entry whose PIN was actually evaluated and failed — the
    // loop returns on the first mismatch, so at most one wrong PIN
    // is ever tested per request, and one spend = one evaluated
    // guess, like the single-scan route. Spend nothing when no PIN
    // was evaluated and failed (no eventId, event missing, event
    // has no PIN, PIN correct — including a 200-entry correct-PIN
    // drain, which spends zero). A later entry's PIN was never
    // tested in this request, so its scope is never spent either.
    // Fail-closed: an exhausted budget answers 429, not 403.
    for (const e of body.data.events) {
      if (e.eventId) {
        const event = await getEvent(e.eventId);
        if (event?.doorPin && !doorPinMatches(event.doorPin, e.pin)) {
          const pinLimited = await enforceRateLimit(req, "doorPin", `door-pin:${e.eventId}`);
          if (pinLimited) return pinLimited;
          return errorResponse(ERROR_CODES.WRONG_PIN.message, 403, "WRONG_PIN");
        }
      }
    }
    // Access slice 1: a draft has no door, so its queued entries
    // can never succeed — reject them permanently (the outbox
    // drops them instead of retrying forever) while published
    // entries in the same batch sync exactly as today. Entries
    // resolve their event by scope, else by code/guest lookup.
    const syncable = [];
    const draftRejected = [];
    const blockedByEvent = new Map<string, boolean>();
    for (const e of body.data.events) {
      const gateEventId = e.eventId
        ?? (e.code ? (await getGuestByEntryCode(e.code))?.eventId : undefined)
        ?? (e.guestId ? (await getGuestById(e.guestId))?.eventId : undefined);
      let blocked = false;
      if (gateEventId) {
        blocked = blockedByEvent.get(gateEventId)
          ?? await isAccessBlocked({ action: "guest_or_door", accountId: null, eventId: gateEventId });
        blockedByEvent.set(gateEventId, blocked);
      }
      if (blocked) {
        draftRejected.push({
          operationId: e.operationId,
          reason: ERROR_CODES.EVENT_NOT_PUBLISHED.message,
          error: "EVENT_NOT_PUBLISHED",
          permanent: true,
        });
      } else {
        syncable.push(e);
      }
    }
    const walkinEntries = syncable.filter((e) => e.walkin);
    const scanEntries = syncable.filter((e) => !e.walkin);
    const result = await syncCheckIns(scanEntries);
    const walkinAccepted = [];
    const walkinRejected = [];
    for (const e of walkinEntries) {
      const w = await recordWalkIn(e.eventId!, {
        name: e.walkin!.name, partySize: e.walkin!.partySize,
        operationId: e.operationId, scannedAt: e.scannedAt,
      });
      if (w.outcome === "closed") {
        walkinRejected.push({ operationId: e.operationId, reason: "Walk-ins are closed for this event", error: "WALKIN_CLOSED", permanent: true });
      } else {
        walkinAccepted.push({ operationId: e.operationId, result: {
          ok: true, guestId: w.guestId, guestName: w.guestName,
          tableLabel: null, seatLabel: null,
          enteredAt: w.enteredAt ?? e.scannedAt,
          alreadyEntered: w.replayed, isSample: false, walkinOutcome: w.outcome,
        } });
      }
    }
    return json({
      accepted: [...result.accepted, ...walkinAccepted],
      rejected: [...draftRejected, ...result.rejected, ...walkinRejected],
    });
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
