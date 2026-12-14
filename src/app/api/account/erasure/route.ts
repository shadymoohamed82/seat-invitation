import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import {
  cancelErasureRequest,
  confirmAccountPassword,
  erasurePreview,
  requestErasure,
} from "@/features/account-data";
import { requireAccount } from "@/lib/auth-middleware";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";

/**
 * /api/account/erasure — safe erasure path (market gap 9.10).
 *
 * GET    dry-run preview: counts, blockers, what execution would
 *        delete vs retain anonymised, and any pending request.
 *        Owner session only; counts only, no guest named.
 * POST   record an erasure REQUEST (session + CSRF + fresh
 *        password + explicit confirm). Deletes nothing: execution
 *        is a deliberate operator process — see
 *        docs/account-data-erasure.md for why automating it
 *        flag-off would be unsafe, and what remains.
 * DELETE withdraw the pending request.
 *
 * No account-id parameter anywhere: always the session account.
 * Guests/door never see this surface; nothing is sent anywhere.
 */
const bodySchema = z.object({
  password: z.string().min(1).max(200),
  confirm: z.literal(true),
});

export async function GET(req: NextRequest) {
  const limited = await enforceRateLimit(req, "read", "account-erasure");
  if (limited) return limited;
  const auth = await requireAccount(req);
  if (!auth.ok) return auth.response;
  try {
    return json(await erasurePreview(auth.account.id));
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, "auth", "account-erasure");
  if (limited) return limited;
  const auth = await requireAccount(req, { mutating: true });
  if (!auth.ok) return auth.response;
  const body = await parseBody(req, bodySchema);
  if (!body.ok) return body.response;
  try {
    const confirm = await confirmAccountPassword(auth.account.id, body.data.password);
    if (confirm === "unavailable") {
      return errorResponse(
        "This account signs in without a password, so this step cannot be confirmed here — ask us and we will do it with you.",
        403, "PASSWORD_CONFIRM_UNAVAILABLE",
      );
    }
    if (confirm !== "ok") {
      return errorResponse(
        "That password is wrong — check it and try again.",
        403, "PASSWORD_CONFIRM_FAILED",
      );
    }
    const result = await requestErasure(auth.account.id);
    if (!result.ok) {
      return errorResponse(
        result.code === "ERASURE_ALREADY_REQUESTED"
          ? "You already have an erasure request waiting — you can cancel it below."
          : "This account cannot be erased from here.",
        409, result.code,
      );
    }
    return json({ request: result.request }, 201);
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(req: NextRequest) {
  const limited = await enforceRateLimit(req, "auth", "account-erasure");
  if (limited) return limited;
  const auth = await requireAccount(req, { mutating: true });
  if (!auth.ok) return auth.response;
  try {
    const cancelled = await cancelErasureRequest(auth.account.id);
    if (!cancelled) {
      return errorResponse(
        "There is no erasure request waiting.", 404, "ERASURE_REQUEST_NOT_FOUND",
      );
    }
    return json({ cancelled: true });
  } catch (err) {
    return handleError(err);
  }
}
