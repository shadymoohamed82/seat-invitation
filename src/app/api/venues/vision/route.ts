import { NextRequest } from "next/server";
import { visionBodySchema as visionSchema } from "@/lib/shared/api-schemas/venues";
import { suggestLayoutFromPhoto, withVisionTimeout } from "@/features/seating";
import { VisionError } from "@/lib/shared/vision-provider";
import { defaultVisionProvider } from "@/lib/shared/vision-gemini";
import { budgetGuardTripped, countBudgetCall } from "@/features/ai";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { authorizeVision } from "../venue-access";


/**
 * POST /api/venues/vision — upload a hall photo, get a SUGGESTED
 * layout back (tables + features + per-table confidence + what the
 * photo could not show). The suggestion passed the same checkLayout
 * gate as every generator; nothing is saved here — the host confirms
 * it on the review screen first. Without GEMINI_API_KEY this answers
 * 503 with the exact credential needed, where it is created, and what
 * it costs per photo.
 *
 * Ownership (ATLAS W2-05, D-OA2): host-gated — a signed-in account
 * (creation flow) or the event's host (?eventId=&host=). Anonymous,
 * demo and deputy callers get 403 VISION_HOST_REQUIRED and never
 * spend the shared Gemini quota. See src/app/api/venues/venue-access.ts.
 */
export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, "import", "vision");
  if (limited) return limited;
  const gate = await authorizeVision(req);
  if (!gate.ok) return gate.response;
  const body = await parseBody(req, visionSchema);
  if (!body.ok) return body.response;
  // AI-cap sibling (2026-12-24): vision counted toward the shared
  // daily budget but never checked the 90% guard, so the priciest
  // call class could burn past the pool the guard protects for
  // never-shed host drafting. Shed like organize-guests/guest Q&A,
  // before any provider call; describing the hall in words is free
  // and stands.
  if (await budgetGuardTripped()) {
    return json(
      {
        error: "Photo reading is paused for today — describe the hall instead.",
        code: "R-QUOTA",
      },
      429,
    );
  }
  try {
    // L-07: the whole suggestion races a 30 s bound — a provider
    // that ignores its own abort signal still cannot hang the host.
    // The client has its own 30 s bound on top of this one.
    const suggestion = await withVisionTimeout(
      suggestLayoutFromPhoto(
        defaultVisionProvider(),
        body.data.photo,
        body.data.description,
      ),
    );
    // Direction 3, stage 1 (brief §4c): vision calls share the
    // per-project daily AI budget, so a successful suggestion counts
    // once toward the 90% guard — the same counter the write route
    // increments per draft. Best-effort (never fails the suggestion)
    // and success-only, mirroring the write route.
    await countBudgetCall();
    return json({ suggestion });
  } catch (err) {
    if (err instanceof VisionError && err.code === "NO_KEY") {
      return json(
        { error: err.message, code: "NO_KEY", needsKey: "GEMINI_API_KEY" },
        503,
      );
    }
    if (err instanceof VisionError) {
      // The code rides in the body (TIMEOUT included) so the client
      // can show the timeout copy instead of the generic one.
      return json({ error: err.message, code: err.code }, 400);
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
