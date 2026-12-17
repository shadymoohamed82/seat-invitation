/**
 * Organizer/couple photo — client-side optimisation (judge-photo
 * 2026-12-17; decisions in src/lib/shared/photo-compress.ts).
 *
 * What actually happens to a couple photo: it is decoded on the
 * device (EXIF orientation honoured, so portrait shots stay
 * upright), downscaled to at most 1600px on its longest side —
 * never upscaled — and re-encoded WebP (JPEG where the browser
 * cannot encode WebP, e.g. Safari) until it fits the caller's
 * byte budget. Re-encoding from pixels strips EXIF/GPS on device;
 * the server strips again (photo-storage.ts) as defence in depth.
 * A 3–8 MB phone photo lands at ~120–250 KB stored. The server
 * still enforces its own type/size/quota limits.
 *
 * This module is client-safe (no node imports) so components can use it.
 */
import {
  budgetLadder,
  encodeOrder,
  extensionFor,
  fitWithinEdge,
  MAX_SOURCE_PHOTO_BYTES,
  PHOTO_MAX_EDGE,
  photoFileProblem,
} from "@/lib/shared/photo-compress";

export const MAX_PHOTO_BYTES = MAX_SOURCE_PHOTO_BYTES; // before compression
export const MAX_PHOTO_DIMENSION = PHOTO_MAX_EDGE;
export const ALLOWED_PHOTO_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
];

/** Returns an error message (English, plain) or null when the file is fine.
 *  Callers localize via translateKnownMessage (i18n-known-messages.ts). */
export function validatePhotoFile(file: File): string | null {
  const problem = photoFileProblem(file.name, file.type, file.size);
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

/** Decode honouring EXIF orientation; older engines that reject the
 *  options bag get a plain decode (their default is from-image). */
async function decode(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return createImageBitmap(file);
  }
}

/** Draw onto a white-backed canvas (transparent PNGs must not turn
 *  black in JPEG) and encode, verifying the blob type: a browser
 *  that cannot encode WebP silently returns PNG, which can be
 *  larger than the original — never accept a substituted format. */
async function encodeAt(
  bitmap: ImageBitmap,
  maxEdge: number,
  quality: number,
): Promise<Blob | null> {
  const { width, height } = fitWithinEdge(bitmap.width, bitmap.height, maxEdge);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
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
  const bitmap = await decode(file);
  try {
    const blob = await encodeAt(bitmap, PHOTO_MAX_EDGE, 0.82);
    if (!blob) throw new Error("Could not process this photo.");
    return asFile(blob, file.name.replace(/\.[^.]+$/, "") || "photo");
  } finally {
    bitmap.close();
  }
}

/**
 * Resize + re-encode until the photo fits a byte budget (couple
 * photos: 180 KB). Walks the quality-before-pixels ladder; if no
 * rung fits (pathological noise), returns the smallest result
 * rather than refusing — the server quota stays the hard bound
 * and answers calmly. Throws only when decode/encode itself fails
 * (e.g. HEIC in Chrome), which callers already show calmly.
 */
export async function resizePhotoToBudget(
  file: File,
  maxBytes: number,
): Promise<File> {
  const bitmap = await decode(file);
  try {
    let smallest: Blob | null = null;
    for (const attempt of budgetLadder()) {
      const blob = await encodeAt(bitmap, attempt.maxEdge, attempt.quality);
      if (!blob) continue;
      if (!smallest || blob.size < smallest.size) smallest = blob;
      if (blob.size <= maxBytes) return asFile(blob, "wedding-photo");
    }
    if (smallest) return asFile(smallest, "wedding-photo");
    throw new Error("Could not process this photo.");
  } finally {
    bitmap.close();
  }
}
