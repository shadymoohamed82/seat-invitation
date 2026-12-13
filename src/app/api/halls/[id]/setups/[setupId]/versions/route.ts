import { NextRequest } from "next/server";
import {
  enforceRateLimit, errorResponse, handleError, json, parseBody,
} from "@/lib/api";
import { requireAccount } from "@/lib/auth-middleware";
import { addSetupVersion } from "@/features/halls";
import { hallLayoutSchema, hallNotFound } from "@/lib/shared/api-schemas/halls";

/**
 * Edit a setup = append a new version (Wave 3 Slice 3). Events
 * already created keep the version they pinned — this route can
 * never move a booked guest, by construction.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; setupId: string }> },
) {
  const limited = await enforceRateLimit(req, "import", "halls:versions");
  if (limited) return limited;
  const auth = await requireAccount(req, { mutating: true });
  if (!auth.ok) return auth.response;
  const body = await parseBody(req, hallLayoutSchema);
  if (!body.ok) return body.response;
  try {
    const { id, setupId } = await params;
    const version = await addSetupVersion(auth.account.id, id, setupId, body.data);
    if (!version) return errorResponse(hallNotFound, 404, "NOT_FOUND");
    return json({ version }, 201);
  } catch (err) {
    if (err instanceof Error && /cannot|no tables/.test(err.message)) {
      return errorResponse(err.message, 400, "VALIDATION_FAILED");
    }
    return handleError(err);
  }
}
