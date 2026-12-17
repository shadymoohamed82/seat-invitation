import { NextRequest } from "next/server";
import { enforceRateLimit, errorResponse, handleError } from "@/lib/api";
import { requireAccount } from "@/lib/auth-middleware";
import { getHallPhoto, hallPhotoHash } from "@/features/halls";
import { hallNotFound } from "@/lib/shared/api-schemas/halls";

/**
 * The hall's hero photo, served by hash reference (Wave 3 Slice 3).
 * Owner-only (a hall card is private host data, unlike a guest
 * invitation banner): another account gets the same 404 as a
 * missing hall. The `v` param is the content hash prefix, so a
 * changed photo is a different URL and the private cache is safe.
 */
const SERVABLE = /^data:(image\/jpeg|image\/png|image\/webp);base64,(.+)$/;

export async function GET(
  req: NextRequest, { params }: { params: Promise<{ id: string }> },
) {
  const limited = await enforceRateLimit(req, "expensiveRead", "halls:photo");
  if (limited) return limited;
  const auth = await requireAccount(req);
  if (!auth.ok) return auth.response;
  try {
    const stored = await getHallPhoto(auth.account.id, (await params).id);
    const match = stored ? SERVABLE.exec(stored) : null;
    if (!stored || !match) return errorResponse(hallNotFound, 404, "NOT_FOUND");
    const version = hallPhotoHash(stored).slice(0, 16);
    const etag = `"${version}"`;
    // D7: immutable only for the exact ?v=<hash> URL (see the
    // venue photo route); a bare/stale-v URL revalidates.
    const versioned = req.nextUrl.searchParams.get("v") === version;
    const headers = {
      "Cache-Control": versioned
        ? "private, max-age=31536000, immutable"
        : "private, max-age=300, must-revalidate",
      ETag: etag,
      "X-Content-Type-Options": "nosniff",
      "Content-Type": match[1],
    };
    if (req.headers.get("if-none-match") === etag) {
      return new Response(null, { status: 304, headers });
    }
    const bytes = Buffer.from(match[2], "base64");
    return new Response(bytes as unknown as BodyInit, { headers });
  } catch (err) {
    return handleError(err);
  }
}
