/**
 * Organizer logo — client-side processing (Phase 4, Direction 1+2, O4;
 * all-inputs slice A 2026-12-17: every image format).
 *
 * CANONICAL HOME (step 1, feature boundaries): this file lives in
 * src/lib/shared/. It was the organizer pilot's logo.ts, promoted for
 * the same reason as organizer-identity.ts: the server-side logo
 * gates (logo-server.ts, in the organizer feature) need these limits
 * as values, and the boundary checker forbids feature siblings from
 * importing each other's values — so the limits live in shared, and
 * the organizer feature's public index re-exports every name below
 * unchanged. The server enforces the SAME gates on the save path
 * (organizer-logo-server.ts) — a direct API call cannot store a logo
 * this file would have refused.
 *
 * Client-safe: no node imports — the profile editor runs this in the
 * browser before upload, so the upload itself is small and the stored
 * data URL is already a clean mark.
 *
 * FORMATS (all-inputs A): the source may be anything the photo
 * pipeline can open — JPEG/PNG/WebP/GIF/AVIF/BMP/TIFF/ICO/HEIC/HEIF
 * (animated keeps its first frame), by content sniff, not by name.
 * Raster sources are re-encoded to a transparent PNG letterbox, so
 * the STORED types never change. SVG stays vector (below).
 *
 * THE GATES (proposal §2b):
 * - Square-ish: aspect between 1:3 and 3:1. A wider/taller image
 *   letterboxed into a square is a sliver nobody can read — refused
 *   with a reason, not silently shrunk.
 * - Minimum size: 256 px on the short side. Smaller than that, the
 *   mark turns blurry even at host-line scale. (An ICO tops out at
 *   256 px, so only a full-size one passes — calmly, by this gate.)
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
 *   bytes). HARDENED (all-inputs A): the stored bytes must carry no
 *   active content (script, event handlers, javascript: links,
 *   foreignObject, external references) — the logo renders on
 *   public invitations, and stored bytes must stay inert on every
 *   surface, not only inside an <img>. The server enforces the
 *   same gates on the save path (organizer-logo-server.ts).
 *
 * Errors are CODES, not strings: the editor maps each code to an
 * in-language dictionary reason (language purity — a producer that
 * returns English text would leak English into the Arabic UI).
 */
import {
  extensionFormat,
  mimeFormat,
  sniffImageFormat,
  svgActiveContentProblem,
  unsupportedFormatName,
} from "@/lib/shared/image-format";
import { decodeImageFile, ImageDecodeError } from "@/lib/shared/image-decode";
import { PHOTO_ACCEPT } from "@/lib/shared/photo-compress";

/** Logo cap, in characters — the template snapshot photo cap precedent. */
export const ORGANIZER_LOGO_MAX_CHARS = 400_000;

/** Minimum short side, in px — below this the mark turns blurry. */
export const LOGO_MIN_SHORT_SIDE_PX = 256;

/** Widest/tallest aspect a mark may have (3:1 either way). */
export const LOGO_MAX_ASPECT = 3;

/** Letterbox target, in px (steps down to 384, then 256, over the cap). */
export const LOGO_TARGET_PX = 512;

/** STORED logo types — what may sit in the database. Source files
 *  may be any decodable format; raster sources are re-encoded to
 *  PNG here, so this list (and the server gate reading it) does
 *  not grow with the source formats. */
export const LOGO_ALLOWED_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/svg+xml",
] as const;

/** The one picker list for the logo input — same formats as photos. */
export const LOGO_ACCEPT = PHOTO_ACCEPT;

/** Pre-resize source cap. Raised 5 MB → 25 MB with the photo
 *  pipeline (all-inputs A): a HEIC/JPEG logo shot on a phone is
 *  routinely over 5 MB, and the stored size is bounded by the
 *  char cap after re-encode, never by this number. The dict
 *  wording still says 5 MB — a named leftover (dicts at cap),
 *  mapped calmly in i18n-known-messages.ts. */
export const LOGO_MAX_FILE_BYTES = 25 * 1024 * 1024;

/** SVG files must fit the data-URL cap as-is (base64 is ~4/3 of the file). */
export const LOGO_MAX_SVG_BYTES = 280_000;

export type LogoErrorCode =
  | "wrong-type"
  | "too-big"
  | "too-small"
  | "too-wide"
  | "too-large"
  | "unreadable";

/** The file-level gates (type + size), before any decoding.
 *  Content is sniffed in processLogoFile and wins over name/MIME;
 *  this gate refuses only what is certainly wrong. */
export function validateLogoFile(file: File): LogoErrorCode | null {
  if (file.size === 0) return "unreadable";
  if (unsupportedFormatName(file.name)) return "wrong-type";
  // The SVG byte cap applies to sniffed SVG in processLogoFile —
  // a PNG named .svg must not be refused for its name.
  if (file.size > LOGO_MAX_FILE_BYTES) return "too-big";
  if (mimeFormat(file.type) || extensionFormat(file.name)) return null;
  const mime = file.type.trim().toLowerCase();
  const hasExtension = /\.[a-z0-9]+$/i.test(file.name.trim());
  if (!hasExtension && (mime === "" || mime === "application/octet-stream" ||
      mime.startsWith("image/"))) {
    return null; // the magic bytes decide
  }
  return "wrong-type";
}

function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  let binary = "";
  const chunk = 32768;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

/** Stored-SVG path: clean, capped, inert bytes or a calm refusal.
 *  The data URL is built from the sniffed type, never the name the
 *  file arrived with. */
async function processSvgLogo(
  file: File,
): Promise<{ ok: true; dataUrl: string } | { ok: false; error: LogoErrorCode }> {
  if (file.size > LOGO_MAX_SVG_BYTES) return { ok: false, error: "too-large" };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  if (svgActiveContentProblem(text)) return { ok: false, error: "unreadable" };
  const dataUrl = bytesToDataUrl(bytes, "image/svg+xml");
  if (dataUrl.length > ORGANIZER_LOGO_MAX_CHARS) {
    return { ok: false, error: "too-large" };
  }
  return { ok: true, dataUrl };
}

function letterboxToDataUrl(
  source: CanvasImageSource,
  width: number,
  height: number,
  size: number,
): string | null {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const scale = Math.min(size / width, size / height);
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(source, Math.round((size - w) / 2), Math.round((size - h) / 2), w, h);
  return canvas.toDataURL("image/png");
}

/**
 * Validate + process a logo file into the data URL to store.
 * Raster images (any decodable format) are letterboxed (never
 * stretched) into a transparent square PNG; clean SVGs pass
 * through as-is. Every refusal names its code — empty, corrupt,
 * wrong-content and undecodable-in-this-browser files included.
 */
export async function processLogoFile(
  file: File,
): Promise<{ ok: true; dataUrl: string } | { ok: false; error: LogoErrorCode }> {
  const fileError = validateLogoFile(file);
  if (fileError) return { ok: false, error: fileError };

  const head = new Uint8Array(await file.slice(0, 262144).arrayBuffer());
  const sniffed = sniffImageFormat(head);
  if (!sniffed) return { ok: false, error: "unreadable" };
  if (sniffed.format === "svg") return processSvgLogo(file);

  let decoded;
  try {
    // Scaled decode for huge sources: aspect/min-side gates read
    // the same ratios at 1024px, and no full-size bitmap is held.
    decoded = await decodeImageFile(file, LOGO_TARGET_PX * 2);
  } catch (err) {
    if (err instanceof ImageDecodeError && err.code === "too-large-pixels") {
      return { ok: false, error: "too-big" };
    }
    return { ok: false, error: "unreadable" };
  }
  try {
    const shortSide = Math.min(decoded.width, decoded.height);
    if (shortSide < LOGO_MIN_SHORT_SIDE_PX) {
      return { ok: false, error: "too-small" };
    }
    const aspect = Math.max(decoded.width, decoded.height) / shortSide;
    if (aspect > LOGO_MAX_ASPECT) {
      return { ok: false, error: "too-wide" };
    }
    for (const size of [LOGO_TARGET_PX, 384, 256]) {
      const dataUrl = letterboxToDataUrl(decoded.source, decoded.width, decoded.height, size);
      if (dataUrl && dataUrl.length <= ORGANIZER_LOGO_MAX_CHARS) {
        return { ok: true, dataUrl };
      }
    }
    return { ok: false, error: "too-large" };
  } finally {
    decoded.close();
  }
}
