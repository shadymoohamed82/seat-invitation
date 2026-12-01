import { NextRequest } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { getVenue, setVenuePhoto } from "@/lib/venues";
import { checkRateLimit, errorResponse, handleError, json } from "@/lib/api";

/**
 * Organizer-provided venue photo (optional — a venue works fully
 * without one; the experience is built from its layout data).
 *
 * Defence in depth: the client resizes before upload, AND the server
 * enforces its own limits — type allow-list, 2 MB cap, and a
 * server-generated filename (the uploaded name is never used as a path,
 * so no traversal is possible). Stored under /public/venues/ and served
 * through next/image (AVIF/WebP, lazy).
 */
const MAX_BYTES = 2 * 1024 * 1024;
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = checkRateLimit(req, "import", `photo:${id}`);
  if (limited) return limited;
  try {
    const venue = getVenue(id);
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
    const ext = f.type === "image/png" ? "png" : f.type === "image/webp" ? "webp" : "jpg";
    const filename = `custom-${id}-${crypto.randomBytes(6).toString("hex")}.${ext}`;
    const dir = path.join(process.cwd(), "public", "venues");
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, filename), bytes);
    const updated = setVenuePhoto(id, `/venues/${filename}`);
    return json({ photo: updated?.photo ?? null }, 201);
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    const venue = getVenue(id);
    if (!venue) return errorResponse("Venue not found", 404);
    if (venue.photo) {
      const file = path.join(process.cwd(), "public", venue.photo.replace(/^\//, ""));
      await fs.unlink(file).catch(() => undefined);
    }
    setVenuePhoto(id, null);
    return json({ photo: null });
  } catch (err) {
    return handleError(err);
  }
}
