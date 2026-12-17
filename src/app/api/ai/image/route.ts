import { NextRequest } from "next/server";
import { z } from "zod";
import {
  generateImage,
  IMAGE_ASPECTS,
  IMAGE_PROMPT_MAX,
  ImageGenError,
} from "@/features/ai/image-provider";
import { countBudgetCall } from "@/features/ai";
import { enforceRateLimit, handleError, json, parseBody } from "@/lib/api";
import { authorizeEvent, requireAccount } from "@/lib/auth-middleware";
import { isDemoEvent } from "@/lib/host-auth";

/**
 * POST /api/ai/image — generate one invitation artwork image
 * from the host's description (imagefix slice, 2026-12-17).
 * Returns { image: { dataUrl, mimeType, model, note } }; nothing
 * is saved here — the host sees it and chooses to use it, the
 * same confirm-first pattern as vision suggestions.
 *
 * Gate mirrors /api/venues/vision: image generation spends real
 * money per call (~$0.04, no free tier — see image-provider.ts),
 * so host-only: a signed-in account (creation flow) or the
 * event's host (?eventId=, "ai" action). Anonymous, demo and
 * deputy callers never spend it. Failures answer the typed code
 * + a host-readable reason with the honest fallback (own photo /
 * occasion picture) — never a substitute image.
 */
const imageSchema = z.object({
  prompt: z.string().min(3).max(IMAGE_PROMPT_MAX),
  aspect: z.enum(IMAGE_ASPECTS).optional(),
});

async function authorizeImage(req: NextRequest) {
  const eventId = req.nextUrl.searchParams.get("eventId");
  if (eventId) {
    if (isDemoEvent(eventId)) return false;
    const auth = await authorizeEvent(req, eventId, "ai", { mutating: true });
    return auth.ok;
  }
  const auth = await requireAccount(req, { mutating: true });
  return auth.ok;
}

export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, "import", "ai-image");
  if (limited) return limited;
  if (!(await authorizeImage(req))) {
    return json(
      {
        error:
          "Image generation needs the host — sign in, or open it from your management link, and try again.",
        code: "IMAGE_HOST_REQUIRED",
      },
      403,
    );
  }
  const body = await parseBody(req, imageSchema);
  if (!body.ok) return body.response;
  try {
    const image = await generateImage(body.data.prompt, body.data.aspect);
    await countBudgetCall();
    return json({ image });
  } catch (err) {
    if (err instanceof ImageGenError) {
      const status =
        err.code === "NO_KEY" || err.code === "QUOTA" || err.code === "MODEL_UNAVAILABLE"
          ? 503
          : err.code === "BAD_PROMPT"
            ? 400
            : 502;
      return json(
        {
          error: err.message,
          code: err.code,
          ...(err.code === "NO_KEY" ? { needsKey: "GEMINI_API_KEY" } : {}),
        },
        status,
      );
    }
    return handleError(err);
  }
}

/** Wrong-method calls get the unified { error, code } shape. */
export async function GET() {
  return json({ error: "Method not allowed", code: "METHOD_NOT_ALLOWED" }, 405);
}
