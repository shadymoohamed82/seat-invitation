import { NextRequest } from "next/server";
import { weddingFilmBodySchema as bodySchema } from "@/lib/shared/api-schemas/events";
import { getEvent } from "@/features/events";
import { getWeddingFilm, saveWeddingFilm } from "@/features/wedding-film";
import { resolveWeddingPhase } from "@/lib/shared/wedding-film";
import { authorizeEvent } from "@/lib/auth-middleware";
import {
  enforceRateLimit,
  errorResponse,
  handleError,
  json,
  parseBody,
} from "@/lib/api";

/**
 * Wedding film (Wave 4, W4-04).
 * GET — guest read on the ONE link (and private links): the film
 * only when the host enabled it, plus the phase the link is in
 * right now. No guest data, no seats, no price/lock — ever.
 * PUT — host-managed (manage gate): photos capped 7 × ~180 KB and
 * EXIF-stripped server-side, music is a bundled track id only.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "read", `wedding-film:${id}`);
  if (limited) return limited;
  try {
    const event = await getEvent(id);
    if (!event) return errorResponse("Event not found", 404);
    const film = await getWeddingFilm(id);
    if (!film) return json({ film: null, phase: null });
    if (!film.enabled) {
      // Guests see nothing; the host still reads their draft film
      // back in Settings (manage gate, same as the PUT).
      const auth = await authorizeEvent(req, id, "manage", { mutating: false });
      if (!auth.ok) return json({ film: null, phase: null });
      return json({ film, phase: null });
    }
    return json({
      film,
      phase: resolveWeddingPhase(film, event.date, new Date()),
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `wedding-film:${id}`);
  if (limited) return limited;
  try {
    if (!(await getEvent(id))) return errorResponse("Event not found", 404);
    const auth = await authorizeEvent(req, id, "manage", {
      mutating: true,
      forbiddenMessage:
        "This change needs the host link — open the dashboard from your host link and try again.",
    });
    if (!auth.ok) return auth.response;
    const body = await parseBody(req, bodySchema);
    if (!body.ok) return body.response;
    const result = await saveWeddingFilm(id, body.data);
    if (!result.ok) {
      return errorResponse(`Wedding film refused: ${result.reason}`, 400);
    }
    return json({ film: result.film });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
