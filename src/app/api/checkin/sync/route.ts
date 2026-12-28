import { NextRequest } from "next/server";
import { checkinSyncBodySchema as syncSchema } from "@/lib/shared/api-schemas/checkin";
import { syncCheckIns } from "@/features/checkin";
import { recordWalkIn, OperationConflictError } from "@/features/door-rush";
import { enforceRateLimit, ERROR_CODES, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { getEvent, upgradeDoorPinIfLegacy, verifyDoorPin } from "@/features/events";
import { getGuestByEntryCode, getGuestById } from "@/features/guests";
import { isAccessBlocked } from "@/features/access";
import { requireDoorCredential } from "@/lib/door-credential";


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
    // Security A: sync is a door API — the door credential is
    // mandatory for every entry that resolves to a real event
    // (header, or the per-entry body value the outbox carries),
    // PIN or no PIN; a set PIN remains an additional factor. An
    // entry that resolves to no event (unknown code/guest) is left
    // for syncCheckIns to reject NOT_FOUND — it can check nobody
    // in and leaks nothing. First failure refuses the batch, so a
    // revoked credential can never drain a queued manual/walk-in.
    for (const e of body.data.events) {
      const resolvedEventId = e.eventId
        ?? (e.code ? (await getGuestByEntryCode(e.code))?.eventId : undefined)
        ?? (e.guestId ? (await getGuestById(e.guestId))?.eventId : undefined);
      if (!resolvedEventId) continue;
      const event = await getEvent(resolvedEventId);
      // Nonexistent event: nothing to protect, sync rejects the
      // entry downstream exactly as before.
      if (!event) continue;
      const credGate = await requireDoorCredential(req, resolvedEventId, e.doorCredential);
      if (credGate) return credGate;
      if (event?.doorPin && !(await verifyDoorPin(event.doorPin, e.pin))) {
        const pinLimited = await enforceRateLimit(req, "doorPin", `door-pin:${resolvedEventId}`);
        if (pinLimited) return pinLimited;
        return errorResponse(ERROR_CODES.WRONG_PIN.message, 403, "WRONG_PIN");
      }
      if (event?.doorPin) await upgradeDoorPinIfLegacy(resolvedEventId, event.doorPin, e.pin);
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
      let w;
      try {
        w = await recordWalkIn(e.eventId!, {
          name: e.walkin!.name, partySize: e.walkin!.partySize,
          operationId: e.operationId, scannedAt: e.scannedAt,
          sectionId: e.sectionId,
        });
      } catch (err) {
        if (err instanceof OperationConflictError) {
          walkinRejected.push({ operationId: e.operationId, reason: err.message, error: "CONFLICT", permanent: true });
          continue;
        }
        // Per-entry isolation (market-ops slice C): one poison
        // walk-in (its event was deleted while the door was
        // offline) used to throw the WHOLE batch — scans already
        // committed but never acked, the outbox retrying the same
        // head batch forever, later scans never draining. A
        // missing event can never succeed: permanent. Anything
        // else is transient for THIS entry only; the rest of the
        // batch still acks and the queue keeps making progress.
        const message = err instanceof Error ? err.message : "Unknown error";
        const missing = message === "Event not found";
        const noHall = /which hall/.test(message);
        walkinRejected.push({
          operationId: e.operationId,
          reason: missing ? "Unknown entry code" : message,
          error: missing ? "NOT_FOUND" : noHall ? "WRONG_HALL" : "ERROR",
          permanent: missing || noHall,
        });
        continue;
      }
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
