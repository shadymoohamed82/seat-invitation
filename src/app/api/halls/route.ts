import { NextRequest } from "next/server";
import {
  enforceRateLimit, errorResponse, handleError, json, parseBody,
} from "@/lib/api";
import { requireAccount } from "@/lib/auth-middleware";
import { createHall, listHalls } from "@/features/halls";
import { createHallSchema } from "@/lib/shared/api-schemas/halls";

/**
 * My halls collection (Wave 3 Slice 3). Account-only: a hall is an
 * owned asset, so anonymous callers get 401 and the list is always
 * the caller's own — never another host's halls.
 * GET  /api/halls — my halls (photo, capacity, setups, past nights).
 * POST /api/halls — build/save a hall standalone, no event first.
 */
export async function GET(req: NextRequest) {
  const limited = await enforceRateLimit(req, "read", "halls:list");
  if (limited) return limited;
  const auth = await requireAccount(req);
  if (!auth.ok) return auth.response;
  try {
    return json({ halls: await listHalls(auth.account.id) });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, "import", "halls:create");
  if (limited) return limited;
  const auth = await requireAccount(req, { mutating: true });
  if (!auth.ok) return auth.response;
  const body = await parseBody(req, createHallSchema);
  if (!body.ok) return body.response;
  try {
    const hall = await createHall(auth.account.id, body.data);
    return json({ hall }, 201);
  } catch (err) {
    if (err instanceof Error && /cannot|Give the hall|no tables/.test(err.message)) {
      return errorResponse(err.message, 400, "VALIDATION_FAILED");
    }
    return handleError(err);
  }
}
