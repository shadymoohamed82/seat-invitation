import { NextRequest } from "next/server";
import { approvalDecideBodySchema as decideSchema, approvalBulkBodySchema as bulkSchema } from "@/lib/shared/api-schemas/events";
import { getEvent } from "@/features/events";
import { listPendingGeneralGuests } from "@/features/guests";
import {
  decideBulk,
  decideHoldRequest,
  flagHoldRequests,
  listHoldRequests,
  sweepDeadlineRequests,
} from "@/features/guests";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { authorizeEvent } from "@/lib/auth-middleware";
import { readLimitedBody } from "@/lib/upload-body";
import { isTeamViewer, redactGuestForViewer } from "@/lib/shared/viewer-guest";
import { gateGuestCap } from "@/features/access";

/**
 * The approval queue (v2.7, control dial + door tool) — one place
 * where the host sees everything waiting on them:
 * - general-link guests waiting for approval (source "general",
 *   not yet approved),
 * - seat-pick requests waiting for approval (pick_mode "approval"),
 * - the general-link open count (how many times the spreading link
 *   was opened) and the host-set approval expectation.
 * Host-gated, like every other management read.
 *
 * v2.8 Wave 2: the GET also sweeps deadline-passed requests (they
 * are auto-declined at the numbers deadline, §c.2) and each pending
 * request carries its rule flags (hard = never approvable, soft =
 * bends a rule the host stated), so the queue UI can filter and the
 * bulk actions can trust them.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "read", `approvals:${id}`);
  if (limited) return limited;
  try {
    const event = await getEvent(id);
    if (!event) return errorResponse("Event not found", 404);
    const auth = await authorizeEvent(req, id, "view", { forbiddenMessage: "The approval queue needs the management link." });
    if (!auth.ok) return auth.response;
    await sweepDeadlineRequests(id);
    // Least privilege (slice C): "view" includes the team viewer,
    // who observes only — pendingGuests must not hand back the
    // guest token/entry code/phone/note/answers the main event
    // GET redacts and export denies. Member+ keep the full rows.
    const viewerOnly = isTeamViewer(auth.caller.role, auth.caller.teamRole);
    // Lane A: predicate-scoped read — listGuests loaded the whole
    // guest table (+ bookings + check-ins) to filter these in JS.
    const pendingGuests = (await listPendingGeneralGuests(id))
      .map((g) => (viewerOnly ? redactGuestForViewer(g) : g));
    // Slice H: flags for the whole queue from one shared context
    // (flagHoldRequests), not one hall+rules reload per request.
    const pending = await listHoldRequests(id, "pending");
    const flags = await flagHoldRequests(id, pending);
    return json({
      pickMode: event.pickMode,
      approvalExpectation: event.approvalExpectation,
      generalLinkOpens: event.generalLinkOpens,
      pendingGuests,
      holdRequests: pending.map((r, i) => ({ ...r, flags: flags[i] })),
    });
  } catch (err) {
    return handleError(err);
  }
}



export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `approvals:${id}`);
  if (limited) return limited;
  // Hard-A: bounded read (was unbounded req.json() before auth).
  const bounded = await readLimitedBody(req, 16 * 1024);
  if (!bounded.ok) return errorResponse("That request is too big.", 413);
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(bounded.bytes));
  } catch {
    return errorResponse("Invalid JSON body", 400, "INVALID_JSON");
  }
  const auth = await authorizeEvent(req, id, "manage", { mutating: true, forbiddenMessage: "Approving a seat pick needs the management link." });
  if (!auth.ok) return auth.response;
  try {
    if (!await getEvent(id)) return errorResponse("Event not found", 404);
    // v2.8 Wave 2: bulk decide — additive alongside the single
    // {requestId, approve} shape. The bulk result names the counts
    // the host saw before confirming, so the UI can show what
    // actually happened (approved / declined / blocked / left).
    const bulk = bulkSchema.safeParse(raw);
    if (bulk.success) {
      // Access slice 3: bulk approval asserts the cap policy
      // (delta 0 — seat picks of already-counted guests; admits in
      // published overflow, refuses cancelled/finished by name).
      // Declining is always allowed.
      if (bulk.data.bulk !== "decline-all") {
        const capGate = await gateGuestCap(id, 0, "bulk_approval");
        if (capGate) return capGate;
      }
      return json(await decideBulk(id, bulk.data.bulk, bulk.data.reason ?? null));
    }
    const single = decideSchema.safeParse(raw);
    if (!single.success) {
      return errorResponse(
        single.error.issues.map((i) => i.message).join("; "),
        400,
        "VALIDATION_FAILED",
      );
    }
    if (single.data.approve) {
      const capGate = await gateGuestCap(id, 0, "approval");
      if (capGate) return capGate;
    }
    const result = await decideHoldRequest(
      id,
      single.data.requestId,
      single.data.approve,
      single.data.reason ?? null,
    );
    return json(result);
  } catch (err) {
    return handleError(err);
  }
}
