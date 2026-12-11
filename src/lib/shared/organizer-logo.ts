/**
 * Organizer logo — client-side processing (Phase 4, Direction 1+2, O4).
 *
 * CANONICAL HOME (step 1, feature boundaries): this file lives in
 * src/lib/shared/. It was the organizer pilot's logo.ts, promoted for
 * the same reason as organizer-identity.ts: the server-side logo
 * gates (logo-server.ts, in the organizer feature) need these limits
 * as values, and the boundary checker forbids feature siblings from
 * importing each other's values — so the limits live in shared, and
 * the organizer feature's public index re-exports every name below
 * unchanged. The server enforces the SAME gates on the save path
 * (logo-server.ts) — a direct API call cannot store a logo this file
 * would have refused.
 *
 * Client-safe: no node imports — the profile editor runs this in the
 * browser before upload, so the upload itself is small and the stored
 * data URL is already a clean mark.
 *
 * THE GATES (proposal §2b):
 * - Square-ish: aspect between 1:3 and 3:1. A wider/taller image
 *   letterboxed into a square is a sliver nobody can read — refused
 *   with a reason, not silently shrunk.
 * - Minimum size: 256 px on the short side. Smaller than that, the
 *   mark turns blurry even at host-line scale.
 * - Never stretch: the image is drawn CONTAIN into a transparent
 *   square canvas (letterbox), never cover, never distorted.
 *   Transparent PNG is the output format, so a transparent logo
 *   stays transparent.
 * - Size cap: the stored data URL must fit ORGANIZER_LOGO_MAX_CHARS
 *   (the template snapshot photo cap precedent, 400,000 chars). A
 *   busy 512 px PNG can still exceed it, so the resizer steps down
 *   512 → 384 → 256 before giving up.
 * - SVG: vector, so there is nothing to resize and no dimension to
 *   check — accepted as-is when the file itself fits the cap (the
 *   data URL is ~4/3 of the file, so the file pre-check is 280,000
 *   bytes). The server enforces the same gates on the save path
 *   (organizer-logo-server.ts) — a direct API call cannot store a
 *   logo this file would have refused.
 *
 * Errors are CODES, not strings: the editor maps each code to an
 * in-language dictionary reason (language purity — a producer that
 * returns English text would leak English into the Arabic UI).
 */

/** Logo cap, in characters — the template snapshot photo cap precedent. */
export const ORGANIZER_LOGO_MAX_CHARS = 400_000;

/** Minimum short side, in px — below this the mark turns blurry. */
export const LOGO_MIN_SHORT_SIDE_PX = 256;

/** Widest/tallest aspect a mark may have (3:1 either way). */
export const LOGO_MAX_ASPECT = 3;

/** Letterbox target, in px (steps down to 384, then 256, over the cap). */
export const LOGO_TARGET_PX = 512;

export const LOGO_ALLOWED_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/svg+xml",
] as const;

/** Pre-resize file cap — the venue-photo precedent (5 MB). */
export const LOGO_MAX_FILE_BYTES = 5 * 1024 * 1024;

/** SVG files must fit the data-URL cap as-is (base64 is ~4/3 of the file). */
export const LOGO_MAX_SVG_BYTES = 280_000;

export type LogoErrorCode =
  | "wrong-type"
  | "too-big"
  | "too-small"
  | "too-wide"
  | "too-large"
  | "unreadable";

/** The file-level gates (type + size), before any decoding. */
export function validateLogoFile(file: File): LogoErrorCode | null {
  if (!(LOGO_ALLOWED_TYPES as readonly string[]).includes(file.type)) {
    return "wrong-type";
  }
  if (file.type === "image/svg+xml" && file.size > LOGO_MAX_SVG_BYTES) {
    return "too-large";
  }
  if (file.size > LOGO_MAX_FILE_BYTES) {
    return "too-big";
  }
  return null;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not process this photo."));
    reader.readAsDataURL(file);
  });
}

function letterboxToDataUrl(
  bitmap: ImageBitmap,
  size: number,
): string | null {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const scale = Math.min(size / bitmap.width, size / bitmap.height);
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(bitmap, Math.round((size - w) / 2), Math.round((size - h) / 2), w, h);
  return canvas.toDataURL("image/png");
}

/**
 * Validate + process a logo file into the data URL to store.
 * Raster images are letterboxed (never stretched) into a transparent
 * square; SVGs pass through as-is. Every refusal names its code.
 */
export async function processLogoFile(
  file: File,
): Promise<{ ok: true; dataUrl: string } | { ok: false; error: LogoErrorCode }> {
  const fileError = validateLogoFile(file);
  if (fileError) return { ok: false, error: fileError };

  if (file.type === "image/svg+xml") {
    try {
      const dataUrl = await fileToDataUrl(file);
      if (dataUrl.length > ORGANIZER_LOGO_MAX_CHARS) {
        return { ok: false, error: "too-large" };
      }
      return { ok: true, dataUrl };
    } catch {
      return { ok: false, error: "unreadable" };
    }
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return { ok: false, error: "unreadable" };
  }
  try {
    const shortSide = Math.min(bitmap.width, bitmap.height);
    if (shortSide < LOGO_MIN_SHORT_SIDE_PX) {
      return { ok: false, error: "too-small" };
    }
    const aspect = Math.max(bitmap.width, bitmap.height) / shortSide;
    if (aspect > LOGO_MAX_ASPECT) {
      return { ok: false, error: "too-wide" };
    }
    for (const size of [LOGO_TARGET_PX, 384, 256]) {
      const dataUrl = letterboxToDataUrl(bitmap, size);
      if (dataUrl && dataUrl.length <= ORGANIZER_LOGO_MAX_CHARS) {
        return { ok: true, dataUrl };
      }
    }
    return { ok: false, error: "too-large" };
  } finally {
    bitmap.close();
  }
}
