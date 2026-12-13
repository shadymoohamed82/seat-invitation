import { NextRequest } from "next/server";
import { enforceRateLimit, errorResponse, handleError, json } from "@/lib/api";
import { requireAccount } from "@/lib/auth-middleware";
import { getHall, hallConflicts } from "@/features/halls";
import { hallNotFound } from "@/lib/shared/api-schemas/halls";

/**
 * Calendar check (Wave 3 Slice 3): same-day nights in this hall,
 * named. Warn-not-block — the answer informs the one-tap sheet;
 * creation itself also returns the warnings and still succeeds.
 */
export async function GET(
  req: NextRequest, { params }: { params: Promise<{ id: string }> },
) {
  const limited = await enforceRateLimit(req, "read", "halls:conflicts");
  if (limited) return limited;
  const auth = await requireAccount(req);
  if (!auth.ok) return auth.response;
  const date = req.nextUrl.searchParams.get("date") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}/.test(date)) {
    return errorResponse("Pick a date first.", 400, "VALIDATION_FAILED");
  }
  try {
    const { id } = await params;
    if (!(await getHall(auth.account.id, id))) {
      return errorResponse(hallNotFound, 404, "NOT_FOUND");
    }
    return json({ conflicts: await hallConflicts(auth.account.id, id, date) });
  } catch (err) {
    return handleError(err);
  }
}
