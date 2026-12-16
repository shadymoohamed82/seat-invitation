import { NextRequest } from "next/server";
import { eventVersionIfExists } from "@/features/events";
import { enforceRateLimit, errorResponse, handleError, json } from "@/lib/api";

/**
 * Tiny change fingerprint for an event (~30 bytes). Clients poll this
 * every 3s and only re-fetch the full dashboard/invite payload when the
 * version changes — the full payload (~50 KB) no longer crosses the wire
 * on every tick. See eventVersion() in src/features/events/live/fingerprints.ts.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "read", `version:${id}`);
  if (limited) return limited;
  try {
    // Slice A: existence + fingerprint in ONE statement (the old
    // getEvent() SELECT * + fingerprint was 2 per 3 s poll).
    const version = await eventVersionIfExists(id);
    if (version === null) return errorResponse("Event not found", 404);
    return json({ version });
  } catch (err) {
    return handleError(err);
  }
}
