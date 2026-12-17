/**
 * Photo compression decisions — pure, node-testable (judge-photo
 * 2026-12-17; all-inputs slice A 2026-12-17). The canvas work
 * lives in src/lib/photo.ts and format sniffing/decoding in
 * src/lib/shared/image-format.ts + image-decode.ts; everything
 * decidable without a browser lives here so behaviour tests can
 * pin it: sizing (never upscale), the quality/dimension ladder
 * that lands a phone photo inside a byte budget, format choice,
 * and which files we accept before compression.
 *
 * Why own code, not browser-image-compression (MIT, checked
 * 2026-12-17): last release 2023, a Web Worker bootstrapped from a
 * blob: URL (CSP friction), and a uzip dependency for WebP on
 * browsers without a native encoder. Our need is one decode, one
 * ladder, two encoders — ~120 lines we own and test beats a stale
 * dependency in the guest-photo path.
 */
import {
  extensionFormat,
  mimeFormat,
  unsupportedFormatName,
} from "@/lib/shared/image-format";

export { fitWithinEdge } from "@/lib/shared/image-format";

/** Before compression. A modern phone photo is 3–8 MB (48 MP /
 *  ProRAW exports more); rejecting at 5 MB refused exactly the
 *  couple photos this pipeline exists to shrink. The cap now only
 *  guards memory on decode; the stored size is bounded by the
 *  budget ladder / server caps, never by this number. */
export const MAX_SOURCE_PHOTO_BYTES = 25 * 1024 * 1024;

/** Longest edge kept for a full-bleed invitation hero on a retina
 *  phone (~430 CSS px × 3 DPR ≈ 1290, headroom for crop/focal). */
export const PHOTO_MAX_EDGE = 1600;

/** The one picker list for every photo/logo input (all-inputs A):
 *  every format the pipeline can open, by MIME and by extension —
 *  extensions matter because Files/WhatsApp shares often carry no
 *  MIME, and some engines only match the picker by extension.
 *  No image/* wildcard: that would offer RAW/PSD files in the
 *  picker only to refuse them; those still get a calm refusal
 *  naming the format when they arrive by drag-drop or paste. */
export const PHOTO_ACCEPT = [
  "image/jpeg", "image/png", "image/webp", "image/gif", "image/avif",
  "image/bmp", "image/tiff", "image/svg+xml", "image/heic",
  "image/heif", "image/heic-sequence", "image/heif-sequence",
  "image/x-icon",
  ".jpg", ".jpeg", ".jfif", ".png", ".apng", ".webp", ".gif",
  ".avif", ".bmp", ".tif", ".tiff", ".svg", ".ico", ".heic",
  ".heif", ".heics", ".heifs",
].join(",");

export type PhotoFileProblem =
  | "not-a-photo"
  | "too-big"
  | "empty"
  | "unsupported-format"
  | null;

/**
 * Pre-decode gate by name/MIME/size. Content is sniffed later in
 * decodeImageFile and wins over both — this gate only refuses
 * what is certainly wrong (empty, RAW/PSD by name, absurd size,
 * a known non-image) and lets everything plausibly-an-image
 * through to the sniff, including no-MIME shares, uppercase
 * extensions, alias MIMEs (image/pjpeg, image/x-ms-bmp) and
 * extensionless files whose bytes will decide.
 */
export function photoFileProblem(
  name: string,
  type: string,
  size: number,
): PhotoFileProblem {
  if (size === 0) return "empty";
  if (unsupportedFormatName(name)) return "unsupported-format";
  if (size > MAX_SOURCE_PHOTO_BYTES) return "too-big";
  if (mimeFormat(type) || extensionFormat(name)) return null;
  const mime = type.trim().toLowerCase();
  const hasExtension = /\.[a-z0-9]+$/i.test(name.trim());
  // Extensionless or unknown-image-MIME: the magic bytes decide.
  if (!hasExtension && (mime === "" || mime === "application/octet-stream" ||
      mime.startsWith("image/"))) {
    return null;
  }
  return "not-a-photo";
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
 * canvas layer's job. Whatever the source format was, the stored
 * photo is always WebP/JPEG — the server contract never changes.
 */
export function encodeOrder(): Array<"image/webp" | "image/jpeg"> {
  return ["image/webp", "image/jpeg"];
}

export function extensionFor(type: string): string {
  return type === "image/webp" ? ".webp" : ".jpg";
}
