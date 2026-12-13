import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import {
  approveGuest,
  getGuestById,
  markReminderSent,
  revokeGuestLink,
  removeGuest,
  restoreGuest,
  setGuestPhone,
} from "@/features/guests";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { authorizeEvent } from "@/lib/auth-middleware";
import { idSchema } from "@/lib/sanitize";
import { gateGuestCap } from "@/features/access";
import { GuestCapError } from "@/lib/shared/guest-cap";

const actionSchema = z.object({
  action: z.enum([
    "approve",
    "remove",
    "remind",
    "regenerate-token",
    // ATLAS W2-11: revoke a forwarded link from the Guests row.
    "revoke-link",
    // v2.5 (B): undo a removal. v2.5 (A13/A14): set a guest's phone.
    "restore",
    "set-phone",
  ]),
  // Phone for "set-phone" (empty string clears it).
  phone: z.string().max(20).optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; guestId: string }> },
) {
  const { id, guestId } = await params;
  if (!idSchema.safeParse(guestId).success) {
    return errorResponse("Invalid guest", 400);
  }
  const limited = await enforceRateLimit(req, "import", `guest:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, actionSchema);
  if (!body.ok) return body.response;
  // Approving, removing, reminding or regenerating a guest link is a
  // host action: no valid host secret, no action.
  const auth = await authorizeEvent(req, id, "manage", { mutating: true, forbiddenMessage: "This needs the host link — open the dashboard from your host link and try again." });
  if (!auth.ok) return auth.response;
  try {
    // "restore" works on the tombstone, not the guest row — the guest
    // is already gone, so the existence check below does not apply.
    if (body.data.action === "restore") {
      const restored = await restoreGuest(guestId);
      if (!restored) return errorResponse("Nothing to restore for this guest", 404);
      const guest = await getGuestById(guestId);
      return json({ guest, restored: true });
    }
    const guest = await getGuestById(guestId);
    if (!guest || guest.eventId !== id) {
      return errorResponse("Guest not found", 404);
    }
    switch (body.data.action) {
      case "approve": {
        // Access slice 3: approval asserts the cap policy. The
        // guest already counted as billable while waiting, so
        // delta is 0 — approval admits even in published overflow
        // (admit-and-reconcile), and refuses only on a cancelled /
        // finished night, by name.
        const capGate = await gateGuestCap(id, 0, "approval");
        if (capGate) return capGate;
        return json({ guest: await approveGuest(guestId) });
      }
      case "remove":
        await removeGuest(guestId);
        return json({ removed: true });
      case "remind":
        await markReminderSent(guestId);
        return json({ reminded: true });
      case "regenerate-token":
      case "revoke-link": {
        // Demo honesty: a sample guest has no invite link to
        // revoke (visitors join as themselves) — rotating its
        // entry code would only break the demo's check-in play.
        if (guest.isSample) {
          return errorResponse("A sample guest has no link to revoke.", 400);
        }
        // "manage" already gated this above: host and deputy may
        // revoke (guest operations are the deputy's job); the
        // audit row records which of them did it.
        const actor = auth.caller.role === "deputy" ? "deputy" : "host";
        return json({ guest: await revokeGuestLink(guestId, actor), revoked: true });
      }
      case "set-phone":
        return json({
          guest: await setGuestPhone(guestId, body.data.phone?.trim() ? body.data.phone : null),
        });
    }
  } catch (err) {
    if (err instanceof GuestCapError) return errorResponse(err.message, 403, err.code);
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
