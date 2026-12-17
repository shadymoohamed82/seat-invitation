/**
 * Image decoding — the browser half of all-inputs slice A
 * (2026-12-17). Pure decisions live in image-format.ts; this file
 * turns any file a host shares into pixels, or throws a typed
 * refusal the caller renders calmly. It never crashes the page,
 * never stores anything, and never trusts the file's name/MIME:
 * the sniffed format decides, and the blob handed to the decoder
 * carries the sniffed MIME (an SVG shared with no type would
 * otherwise refuse to load as an image at all).
 *
 * What the decoder gives us, format by format:
 * - Animated GIF/APNG/WebP/AVIF: createImageBitmap decodes the
 *   first frame deterministically, and that still is what a photo
 *   slot keeps. The <img> fallback may catch a later frame — a
 *   still either way, never an animation stored by accident.
 * - EXIF orientation (all 8 values, mirrored included): applied
 *   by the decoder (imageOrientation "from-image"; <img> defaults
 *   to it). We never rotate by hand — that would double-rotate
 *   the engines that already did it.
 * - CMYK / grayscale JPEG, Display-P3: converted to sRGB by the
 *   decoder/canvas, standard for web upload.
 * - Transparency: preserved in the decoded pixels; the caller
 *   decides the backing (white for photos, transparent for logos).
 * - SVG: rasterized through <img>, where script cannot execute
 *   and external resources cannot load. Raw SVG is never stored
 *   as a photo.
 * - HEIC/TIFF/AVIF where the engine has no decoder: both paths
 *   fail and the refusal names the format, with the next step.
 */
import {
  decodeOrder,
  decodePlan,
  FORMAT_LABEL,
  sniffImageDimensions,
  sniffImageFormat,
  svgIntrinsicSize,
  svgWithRasterSize,
  unsupportedFormatName,
  type ImageFormat,
} from "@/lib/shared/image-format";

export type ImageDecodeErrorCode =
  | "empty"
  | "not-a-photo"
  | "unsupported-format"
  | "too-large-pixels"
  | "unreadable";

export class ImageDecodeError extends Error {
  readonly code: ImageDecodeErrorCode;
  /** "HEIC" / "DNG" … when the refusal should name the format. */
  readonly formatLabel: string | null;
  constructor(code: ImageDecodeErrorCode, formatLabel: string | null = null) {
    super(code);
    this.code = code;
    this.formatLabel = formatLabel;
  }
}

export interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  format: ImageFormat;
  animated: boolean;
  close: () => void;
}

const HEAD_BYTES = 262144;
const IMG_DECODE_TIMEOUT_MS = 30000;

async function decodeWithBitmap(
  blob: Blob,
  scaled: { width: number; height: number } | null,
): Promise<ImageBitmap> {
  if (typeof createImageBitmap !== "function") throw new Error("no bitmap decoder");
  try {
    return await createImageBitmap(blob, {
      imageOrientation: "from-image",
      ...(scaled
        ? { resizeWidth: scaled.width, resizeHeight: scaled.height, resizeQuality: "high" as const }
        : {}),
    });
  } catch (err) {
    // Older engines reject the options bag itself; their default
    // orientation is from-image. A scaled decode is NOT retried
    // plain — that would allocate the full bomb we scaled to avoid.
    if (scaled) throw err;
    return createImageBitmap(blob);
  }
}

function decodeWithImg(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    const timer = setTimeout(() => {
      URL.revokeObjectURL(url);
      reject(new Error("image decode timed out"));
    }, IMG_DECODE_TIMEOUT_MS);
    img.onload = () => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      if (img.naturalWidth > 0 && img.naturalHeight > 0) resolve(img);
      else reject(new Error("image has no pixels"));
    };
    img.onerror = () => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      reject(new Error("image could not be decoded"));
    };
    img.src = url;
  });
}

/** SVG text with an explicit raster size at the target edge —
 *  vector artwork rasterizes crisply at exactly the size we store,
 *  upscaling included (there are no pixels to invent). */
async function svgRasterBlob(file: Blob, targetEdge: number): Promise<Blob> {
  const text = await file.text();
  const intrinsic = svgIntrinsicSize(text);
  if (!intrinsic) throw new ImageDecodeError("unreadable", FORMAT_LABEL.svg);
  const scale = targetEdge / Math.max(intrinsic.width, intrinsic.height);
  const width = Math.max(1, Math.round(intrinsic.width * scale));
  const height = Math.max(1, Math.round(intrinsic.height * scale));
  const sized = svgWithRasterSize(text, width, height);
  if (!sized) throw new ImageDecodeError("unreadable", FORMAT_LABEL.svg);
  return new Blob([sized], { type: "image/svg+xml" });
}

/**
 * Decode any shared image file to pixels. Throws ImageDecodeError
 * with a calm code for empty/corrupt/truncated/wrong-content/
 * unsupported/bomb files and for formats this browser cannot
 * decode — callers map the code to in-language copy.
 */
export async function decodeImageFile(
  file: Blob & { name?: string },
  targetEdge: number,
): Promise<DecodedImage> {
  if (file.size === 0) throw new ImageDecodeError("empty");
  const unsupported = file.name ? unsupportedFormatName(file.name) : null;
  if (unsupported) throw new ImageDecodeError("unsupported-format", unsupported);

  const head = new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer());
  const sniffed = sniffImageFormat(head);
  if (!sniffed) throw new ImageDecodeError("not-a-photo");
  const { format, animated } = sniffed;

  const plan = decodePlan(sniffImageDimensions(head, format), targetEdge);
  if (plan.action === "refuse") {
    throw new ImageDecodeError("too-large-pixels", FORMAT_LABEL[format]);
  }
  const scaled = plan.action === "scaled" ? { width: plan.width, height: plan.height } : null;
  const blob = format === "svg"
    ? await svgRasterBlob(file, targetEdge)
    : new Blob([file], { type: sniffed.mime });

  for (const decoder of decodeOrder(format)) {
    try {
      const decoded = decoder === "bitmap"
        ? await decodeWithBitmap(blob, scaled).then((bitmap) => ({
            source: bitmap as CanvasImageSource,
            width: bitmap.width, height: bitmap.height,
            close: () => bitmap.close(),
          }))
        : await decodeWithImg(blob).then((img) => ({
            source: img as CanvasImageSource,
            width: img.naturalWidth, height: img.naturalHeight,
            close: () => { img.src = ""; },
          }));
      // Header dims unknown (exotic variant) and the decoder still
      // produced a bomb: refuse before any canvas is sized from it.
      if (decodePlan(decoded, targetEdge).action === "refuse") {
        decoded.close();
        throw new ImageDecodeError("too-large-pixels", FORMAT_LABEL[format]);
      }
      return { ...decoded, format, animated };
    } catch (err) {
      if (err instanceof ImageDecodeError) throw err;
      // fall through to the next decoder; both failing is the refusal
    }
  }
  throw new ImageDecodeError("unreadable", FORMAT_LABEL[format]);
}
