import { NextRequest } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { getVenue, setVenuePhoto } from "@/lib/venues";
import { isLocalFilePhoto, photoDataUrl } from "@/lib/photo-storage";
import { checkRateLimit, errorResponse, handleError, json } from "@/lib/api";

/**
 * Organizer-provided venue photo (optional — a venue works fully
 * without one; the experience is built from its layout data).
 *
 * Defence in depth: the client resizes before upload, AND the server
 * enforces its own limits — type allow-list, 2 MB cap. Stored IN THE
 * DATABASE as a data URL on the venue row (v2.3 — see
 * src/lib/photo-storage.ts): the old `public/venues/` write went to
 * the lambda filesystem, which does not persist on Vercel, so a
 * live-uploaded photo could 404 the next day. Served through
 * next/image (unoptimized for data URLs, lazy).
 */
const MAX_BYTES = 2 * 1024 * 1024;
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await checkRateLimit(req, "import", `photo:${id}`);
  if (limited) return limited;
  try {
    const venue = await getVenue(id);
    if (!venue) return errorResponse("Venue not found", 404);
    const form = await req.formData();
    const file = form.get("photo");
    if (!file || typeof file !== "object" || !("arrayBuffer" in file)) {
      return errorResponse("No photo was uploaded. Choose a JPG, PNG or WebP image.", 400);
    }
    const f = file as File;
    if (!ALLOWED.has(f.type)) {
      return errorResponse("That file is not a photo. Please upload a JPG, PNG or WebP image.", 400);
    }
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (bytes.length === 0 || bytes.length > MAX_BYTES) {
      return errorResponse("That photo is too big (over 2 MB). Please choose a smaller one.", 400);
    }
    const updated = await setVenuePhoto(id, photoDataUrl(bytes, f.type));
    return json({ photo: updated?.photo ?? null }, 201);
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await checkRateLimit(req, "import", `photo:${id}`);
  if (limited) return limited;
  try {
    const venue = await getVenue(id);
    if (!venue) return errorResponse("Venue not found", 404);
    // Legacy file photos (pre-v2.3) still live under /public/venues/ —
    // remove the file. Database photos die with the column value.
    if (venue.photo && isLocalFilePhoto(venue.photo)) {
      const file = path.join(process.cwd(), "public", venue.photo.replace(/^\//, ""));
      await fs.unlink(file).catch(() => undefined);
    }
    await setVenuePhoto(id, null);
    return json({ photo: null });
  } catch (err) {
    return handleError(err);
  }
}
