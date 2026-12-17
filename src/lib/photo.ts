/**
 * Organizer/couple photo — client-side optimisation (judge-photo
 * 2026-12-17; all-inputs slice A 2026-12-17; decisions in
 * src/lib/shared/photo-compress.ts, format sniffing in
 * image-format.ts, decoding in image-decode.ts).
 *
 * What actually happens to a photo, whatever format it arrived
 * in (JPEG/PNG/WebP/GIF/AVIF/BMP/TIFF/SVG/ICO/HEIC/HEIF, aliases
 * and no-MIME shares included): its magic bytes are sniffed —
 * content wins over name and declared type — it is decoded on the
 * device (EXIF orientation honoured, animated formats keep their
 * first frame, SVG rasterized inertly through <img> and never
 * stored raw), downscaled to at most 1600px on its longest side,
 * never upscaled, and re-encoded WebP (JPEG where the browser
 * cannot encode WebP, e.g. Safari) until it fits the caller's
 * byte budget. Re-encoding from pixels strips EXIF/GPS on device;
 * the server strips again (photo-storage.ts) as defence in depth,
 * and only ever stores JPEG/PNG/WebP — the client re-encode is
 * the normalization point, the server contract is unchanged.
 * Empty, corrupt, truncated, wrong-content and camera-RAW files
 * are refused with a calm message naming the problem; nothing
 * fails silently.
 *
 * This module is client-safe (no node imports) so components can use it.
 */
import {
  budgetLadder,
  encodeOrder,
  extensionFor,
  fitWithinEdge,
  MAX_SOURCE_PHOTO_BYTES,
  PHOTO_ACCEPT,
  PHOTO_MAX_EDGE,
  photoFileProblem,
} from "@/lib/shared/photo-compress";
import {
  decodeImageFile,
  ImageDecodeError,
  type DecodedImage,
} from "@/lib/shared/image-decode";
import { unsupportedFormatName } from "@/lib/shared/image-format";

export { PHOTO_ACCEPT };
export const MAX_PHOTO_BYTES = MAX_SOURCE_PHOTO_BYTES; // before compression
export const MAX_PHOTO_DIMENSION = PHOTO_MAX_EDGE;
export const ALLOWED_PHOTO_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/bmp",
  "image/tiff",
  "image/svg+xml",
  "image/heic",
  "image/heif",
  "image/heic-sequence",
  "image/heif-sequence",
  "image/x-icon",
];

/** Formats some browsers cannot decode: the refusal names them so
 *  the host knows the next step instead of retrying blindly. */
const NAME_THE_FORMAT = new Set(["HEIC", "HEIF", "TIFF", "AVIF"]);

/** Plain-English message for a decode refusal. Callers localize
 *  via translateKnownMessage (i18n-known-messages.ts), which maps
 *  these to existing dictionary sentences — no new dict keys. */
function decodeErrorMessage(err: unknown): string {
  if (err instanceof ImageDecodeError) {
    switch (err.code) {
      case "empty":
        return "That photo file is empty. Please choose another one.";
      case "unsupported-format":
        return `That ${err.formatLabel} file can't be opened here. Please export it as JPG or PNG first.`;
      case "not-a-photo":
        return "That file is not a photo. Please choose a JPG, PNG or WebP image.";
      case "too-large-pixels":
        return "That photo is too large to open here. Please choose a smaller one.";
      case "unreadable":
        return err.formatLabel && NAME_THE_FORMAT.has(err.formatLabel)
          ? `That ${err.formatLabel} photo could not be opened in this browser. Please export it as JPG or PNG and try again.`
          : "Could not process this photo.";
    }
  }
  return "Could not process this photo.";
}

async function decodeOrRefuse(file: File): Promise<DecodedImage> {
  try {
    return await decodeImageFile(file, PHOTO_MAX_EDGE);
  } catch (err) {
    throw new Error(decodeErrorMessage(err));
  }
}

/** Returns an error message (English, plain) or null when the file is fine.
 *  Callers localize via translateKnownMessage (i18n-known-messages.ts). */
export function validatePhotoFile(file: File): string | null {
  const problem = photoFileProblem(file.name, file.type, file.size);
  if (problem === "empty") {
    return "That photo file is empty. Please choose another one.";
  }
  if (problem === "unsupported-format") {
    return `That ${unsupportedFormatName(file.name)} file can't be opened here. Please export it as JPG or PNG first.`;
  }
  if (problem === "not-a-photo") {
    return "That file is not a photo. Please choose a JPG, PNG or WebP image.";
  }
  if (problem === "too-big") {
    return "That photo is too large. Please choose a smaller one.";
  }
  return null;
}

/** Read a File as a data URL (for a photo stored in the database). */
export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not process this photo."));
    reader.readAsDataURL(file);
  });
}

/** Draw onto a white-backed canvas (transparent sources must not
 *  turn black in JPEG) and encode, verifying the blob type: a
 *  browser that cannot encode WebP silently returns PNG, which
 *  can be larger than the original — never accept a substituted
 *  format. */
async function encodeAt(
  decoded: DecodedImage,
  maxEdge: number,
  quality: number,
): Promise<Blob | null> {
  const { width, height } = fitWithinEdge(decoded.width, decoded.height, maxEdge);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(decoded.source, 0, 0, width, height);
  for (const type of encodeOrder()) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, type, quality),
    );
    if (blob && blob.type === type) return blob;
  }
  return null;
}

function asFile(blob: Blob, baseName: string): File {
  return new File([blob], baseName + extensionFor(blob.type), {
    type: blob.type,
  });
}

/** Resize + re-encode to a web-friendly photo. Returns a new File. */
export async function resizePhotoFile(file: File): Promise<File> {
  const decoded = await decodeOrRefuse(file);
  try {
    const blob = await encodeAt(decoded, PHOTO_MAX_EDGE, 0.82);
    if (!blob) throw new Error("Could not process this photo.");
    return asFile(blob, file.name.replace(/\.[^.]+$/, "") || "photo");
  } finally {
    decoded.close();
  }
}

/**
 * Resize + re-encode until the photo fits a byte budget (couple
 * photos: 180 KB). Walks the quality-before-pixels ladder; if no
 * rung fits (pathological noise), returns the smallest result
 * rather than refusing — the server quota stays the hard bound
 * and answers calmly. Throws only a calm known message when the
 * file itself cannot be opened (corrupt, or HEIC/TIFF in a
 * browser without that decoder), which callers already show.
 */
export async function resizePhotoToBudget(
  file: File,
  maxBytes: number,
): Promise<File> {
  const decoded = await decodeOrRefuse(file);
  try {
    let smallest: Blob | null = null;
    for (const attempt of budgetLadder()) {
      const blob = await encodeAt(decoded, attempt.maxEdge, attempt.quality);
      if (!blob) continue;
      if (!smallest || blob.size < smallest.size) smallest = blob;
      if (blob.size <= maxBytes) return asFile(blob, "wedding-photo");
    }
    if (smallest) return asFile(smallest, "wedding-photo");
    throw new Error("Could not process this photo.");
  } finally {
    decoded.close();
  }
}
