import { NextRequest } from "next/server";
import { weddingFilmBodySchema as bodySchema } from "@/lib/shared/api-schemas/events";
import { getEvent } from "@/features/events";
import { getWeddingFilm, saveWeddingFilm } from "@/features/wedding-film";
import { resolveWeddingPhase } from "@/lib/shared/wedding-film";
import { ceremonyFeedFromFilm } from "@/lib/shared/ceremony-feed";
import { resolveGuestInvitation } from "@/features/invitation-design";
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
 * right now, plus `ceremony`: the guest-safe feed of what the
 * couple added (photos/programme/music/dress/location/countdown)
 * into the default ceremony — adding is the opt-in there, the
 * film switch governs phases/gifts/hall only, and
 * showInCeremony=false hides the feed entirely. Phase law: while
 * an enabled film is in save-the-date/thank-you, ceremony is null
 * (no programme/dress leaking around the phase). No guest data,
 * no seats, no price/lock — ever.
 * S3 step 4 guest renderer switch: film + `design` (theme/shape
 * identity, no pattern id) resolve through the head design
 * revision with the live film as content/switches and total
 * fallback to today's film (resolveGuestInvitation). Design
 * reaches guests only with the ceremony feed, an enabled film,
 * or a manage read — a private draft stays private.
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
    const source = await resolveGuestInvitation(id, await getWeddingFilm(id), event.eventType);
    const film = source.film;
    if (!film) {
      return json({ film: null, phase: null, ceremony: null, design: null });
    }
    const ceremony = ceremonyFeedFromFilm(film, event.eventType, source.design);
    if (!film.enabled) {
      // Guests never receive the raw film; they receive the
      // ceremony feed of what the couple added. The host still
      // reads their draft film back in Settings (manage gate).
      const auth = await authorizeEvent(req, id, "manage", { mutating: false });
      if (!auth.ok) {
        return json({
          film: null, phase: null, ceremony,
          design: ceremony ? source.design : null,
        });
      }
      return json({ film, phase: null, ceremony, design: source.design });
    }
    const phase = resolveWeddingPhase(film, event.date, new Date());
    return json({
      film,
      phase,
      ceremony: phase === "invitation" ? ceremony : null,
      design: source.design,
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
        "This change needs the management link — open the dashboard from your management link and try again.",
    });
    if (!auth.ok) return auth.response;
    const body = await parseBody(req, bodySchema);
    if (!body.ok) return body.response;
    const result = await saveWeddingFilm(id, body.data);
    if (!result.ok) {
      if (result.reason === "storage-quota") {
        return errorResponse(
          "Your photos have reached their storage limit — remove a photo from an older event or hall, then try again.",
          413, "STORAGE_QUOTA_EXCEEDED",
        );
      }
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
