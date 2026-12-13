import { NextRequest } from "next/server";
import {
  enforceRateLimit, errorResponse, handleError, json, parseBody,
} from "@/lib/api";
import { requireAccount } from "@/lib/auth-middleware";
import { getHall, updateHall } from "@/features/halls";
import { hallNotFound, patchHallSchema } from "@/lib/shared/api-schemas/halls";

/**
 * One hall (Wave 3 Slice 3). Owner-scoped: another account's hall
 * answers the same 404 as a missing id — existence is private.
 * PATCH edits name/city/photo/defaults/archive only; layout edits
 * append a setup version (setups/[setupId]/versions), never rewrite.
 */
export async function GET(
  req: NextRequest, { params }: { params: Promise<{ id: string }> },
) {
  const limited = await enforceRateLimit(req, "read", "halls:get");
  if (limited) return limited;
  const auth = await requireAccount(req);
  if (!auth.ok) return auth.response;
  try {
    const hall = await getHall(auth.account.id, (await params).id);
    if (!hall) return errorResponse(hallNotFound, 404, "NOT_FOUND");
    return json({ hall });
  } catch (err) {
    return handleError(err);
  }
}

export async function PATCH(
  req: NextRequest, { params }: { params: Promise<{ id: string }> },
) {
  const limited = await enforceRateLimit(req, "import", "halls:patch");
  if (limited) return limited;
  const auth = await requireAccount(req, { mutating: true });
  if (!auth.ok) return auth.response;
  const body = await parseBody(req, patchHallSchema);
  if (!body.ok) return body.response;
  try {
    const hall = await updateHall(auth.account.id, (await params).id, body.data);
    if (!hall) return errorResponse(hallNotFound, 404, "NOT_FOUND");
    return json({ hall });
  } catch (err) {
    if (err instanceof Error && /cannot|Give the hall/.test(err.message)) {
      return errorResponse(err.message, 400, "VALIDATION_FAILED");
    }
    return handleError(err);
  }
}
