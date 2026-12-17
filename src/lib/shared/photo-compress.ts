/**
 * Photo compression decisions — pure, node-testable (judge-photo
 * 2026-12-17). The canvas work lives in src/lib/photo.ts; everything
 * decidable without a browser lives here so behaviour tests can pin
 * it: sizing (never upscale), the quality/dimension ladder that
 * lands a phone photo inside a byte budget, format choice, and
 * which files we accept before compression.
 *
 * Why own code, not browser-image-compression (MIT, checked
 * 2026-12-17): last release 2023, a Web Worker bootstrapped from a
 * blob: URL (CSP friction), and a uzip dependency for WebP on
 * browsers without a native encoder. Our need is one decode, one
 * ladder, two encoders — ~120 lines we own and test beats a stale
 * dependency in the guest-photo path.
 */

/** Before compression. A modern phone photo is 3–8 MB (48 MP /
 *  ProRAW exports more); rejecting at 5 MB refused exactly the
 *  couple photos this pipeline exists to shrink. The cap now only
 *  guards memory on decode; the stored size is bounded by the
 *  budget ladder / server caps, never by this number. */
export const MAX_SOURCE_PHOTO_BYTES = 25 * 1024 * 1024;

/** Longest edge kept for a full-bleed invitation hero on a retina
 *  phone (~430 CSS px × 3 DPR ≈ 1290, headroom for crop/focal). */
export const PHOTO_MAX_EDGE = 1600;

export const PHOTO_ACCEPT =
  "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif";

const ACCEPTED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  // iPhone default format. Safari (where HEIC files come from)
  // decodes it in createImageBitmap; Chrome cannot, and that path
  // fails calmly instead of the file being refused unseen.
  "image/heic",
  "image/heif",
]);

export type PhotoFileProblem = "not-a-photo" | "too-big" | null;

/** Accept by MIME, or by extension when the OS reports no type
 *  (common for .heic shared through Files/WhatsApp). */
export function photoFileProblem(
  name: string,
  type: string,
  size: number,
): PhotoFileProblem {
  const byExtension = /\.(jpe?g|png|webp|heic|heif)$/i.test(name);
  if (!ACCEPTED_TYPES.has(type) && !byExtension) return "not-a-photo";
  if (size > MAX_SOURCE_PHOTO_BYTES) return "too-big";
  return null;
}

/** Fit inside maxEdge, aspect kept, NEVER upscale, min 1px. */
export function fitWithinEdge(
  width: number,
  height: number,
  maxEdge: number,
): { width: number; height: number } {
  const longest = Math.max(width, height, 1);
  const scale = Math.min(1, maxEdge / longest);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export interface EncodeAttempt {
  maxEdge: number;
  quality: number;
}

/**
 * Ladder for a byte budget: spend quality before pixels (a sharp
 * 1600px photo at q0.75 beats a soft 1200px at q0.85 on a phone),
 * then step both down. The last rung is small enough that any
 * real photo fits 180 KB; if even that misses, the caller keeps
 * the smallest result instead of refusing the photo outright.
 */
export function budgetLadder(maxEdge: number = PHOTO_MAX_EDGE): EncodeAttempt[] {
  return [
    { maxEdge, quality: 0.85 },
    { maxEdge, quality: 0.75 },
    { maxEdge: Math.round(maxEdge * 0.875), quality: 0.75 },
    { maxEdge: Math.round(maxEdge * 0.75), quality: 0.7 },
    { maxEdge: Math.round(maxEdge * 0.64), quality: 0.65 },
    { maxEdge: Math.round(maxEdge * 0.5), quality: 0.6 },
    { maxEdge: Math.round(maxEdge * 0.4), quality: 0.55 },
  ];
}

/**
 * Canvas format choice. WebP is ~25–35% smaller than JPEG at equal
 * perceived quality, but Safari's toBlob cannot encode WebP and
 * silently returns PNG — so the caller must verify blob.type and
 * fall back. This decides the order to try; verification is the
 * canvas layer's job.
 */
export function encodeOrder(): Array<"image/webp" | "image/jpeg"> {
  return ["image/webp", "image/jpeg"];
}

export function extensionFor(type: string): string {
  return type === "image/webp" ? ".webp" : ".jpg";
}
