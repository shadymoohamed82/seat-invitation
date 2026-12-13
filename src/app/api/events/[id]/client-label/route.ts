import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import {
  enforceRateLimit,
  errorResponse,
  handleError,
  json,
  parseBody,
} from "@/lib/api";
import { requireAccount } from "@/lib/auth-middleware";
import { setClientLabel } from "@/features/organizer";

/**
 * Private client label (Wave 3 Slice 4, migration 029).
 *
 * PUT /api/events/[id]/client-label — set or clear (empty/null)
 * the signed-in owner's private label for their own event.
 * Account session only (CSRF on mutation, the profile-route
 * precedent): a host secret or deputy secret never writes a
 * label — it is the organizer's own portfolio tag, invisible on
 * every guest/door surface. Another account's event answers 404
 * (no existence leak); the demo refuses 400.
 */
const bodySchema = z.object({
  label: z.string().max(200).nullable(),
});

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `client-label:${id}`);
  if (limited) return limited;
  try {
    const auth = await requireAccount(req, { mutating: true });
    if (!auth.ok) return auth.response;
    const body = await parseBody(req, bodySchema);
    if (!body.ok) return body.response;
    const result = await setClientLabel(auth.account.id, id, body.data.label);
    if (!result.ok) {
      if (result.reason === "demo") {
        return errorResponse("The demo event has no client label.", 400);
      }
      if (result.reason === "too-long") {
        return errorResponse("Client label is too long (60 characters max).", 400);
      }
      return errorResponse("Event not found", 404);
    }
    return json({ label: result.label });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
