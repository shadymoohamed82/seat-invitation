import { NextRequest } from "next/server";
import { z } from "zod";
import { suggestLayoutFromPhoto, VisionError } from "@/lib/vision";
import { defaultVisionProvider } from "@/lib/vision-gemini";
import { checkRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";

const visionSchema = z.object({
  // A data URL (the same upload pipeline as the venue photo: client
  // resize, 2 MB cap enforced again server-side in vision.ts).
  photo: z.string().max(2_000_000),
  description: z.string().max(500).optional(),
});

/**
 * POST /api/venues/vision — upload a hall photo, get a SUGGESTED
 * layout back (tables + features + per-table confidence + what the
 * photo could not show). The suggestion passed the same checkLayout
 * gate as every generator; nothing is saved here — the host confirms
 * it on the review screen first. Without GEMINI_API_KEY this answers
 * 503 with the exact credential needed, where it is created, and what
 * it costs per photo.
 */
export async function POST(req: NextRequest) {
  const limited = await checkRateLimit(req, "import", "vision");
  if (limited) return limited;
  const body = await parseBody(req, visionSchema);
  if (!body.ok) return body.response;
  try {
    const suggestion = await suggestLayoutFromPhoto(
      defaultVisionProvider(),
      body.data.photo,
      body.data.description,
    );
    return json({ suggestion });
  } catch (err) {
    if (err instanceof VisionError && err.code === "NO_KEY") {
      return json(
        { error: err.message, code: "NO_KEY", needsKey: "GEMINI_API_KEY" },
        503,
      );
    }
    if (err instanceof VisionError) {
      return errorResponse(err.message, 400);
    }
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
