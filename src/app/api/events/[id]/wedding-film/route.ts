import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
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

const photoSchema = z.object({
  dataUrl: z.string().max(400_000),
  captionEn: z.string().max(140).optional(),
  captionAr: z.string().max(140).optional(),
});
const bodySchema = z.object({
  enabled: z.boolean(),
  hallChoice: z.enum(["photo", "shape", "ready", "none"]).nullable().optional(),
  hallPhoto: photoSchema.nullable().optional(),
  hallNoteEn: z.string().max(600).optional(),
  hallNoteAr: z.string().max(600).optional(),
  photos: z.array(photoSchema).max(7),
  musicTrackId: z.string().max(60).nullable(),
  familiesEn: z.string().max(200),
  familiesAr: z.string().max(200),
  storyEn: z.string().max(1200),
  storyAr: z.string().max(1200),
  doorsTime: z.string().max(40),
  locationNoteEn: z.string().max(600),
  locationNoteAr: z.string().max(600),
  mapsUrl: z.string().max(500),
  dressEn: z.string().max(600),
  dressAr: z.string().max(600),
  parkingEn: z.string().max(600),
  parkingAr: z.string().max(600),
  childrenEn: z.string().max(600),
  childrenAr: z.string().max(600),
  giftsEn: z.string().max(600),
  giftsAr: z.string().max(600),
  giftLinks: z
    .array(z.object({ label: z.string().max(80), url: z.string().max(500) }))
    .max(3),
  phaseMode: z.enum(["auto", "save-the-date", "invitation", "thank-you"]),
  saveTheDateUntil: z.string().max(40).nullable(),
  thankYouEn: z.string().max(1200),
  thankYouAr: z.string().max(1200),
  program: z.array(z.object({ time: z.string().max(20), labelEn: z.string().max(120), labelAr: z.string().max(120) })).max(6).optional(),
  showCountdown: z.boolean().optional(),
  showMap: z.boolean().optional(),
});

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
