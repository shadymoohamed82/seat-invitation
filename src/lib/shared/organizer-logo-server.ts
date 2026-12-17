/**
 * Organizer logo — SERVER-side gates (Step 4, integration round).
 *
 * Server-only (node Buffer): never import this from a client
 * component — the client gates live in logo.ts (this feature).
 *
 * Step 1 (feature boundaries, 1c): moved to shared — the gates are
 * needed as values by profiles.ts (the upsert is the single server
 * write path), and the boundary checker forbids feature leaves from
 * importing each other's values. Same gates, same messages. The
 * organizer feature's public index re-exports them unchanged.
 *
 * The client resizes before upload, but a direct API call can
 * store any data URL the zod schema lets through, so the server
 * enforces the SAME limits the client does (organizer-logo.ts):
 * - type: PNG / JPEG / WebP / SVG only (the STORED types — source
 *   files may be any decodable format, re-encoded client-side);
 * - raster images: at least 256 px on the short side, aspect at
 *   most 3:1 either way;
 * - SVG: vector, so there is nothing to measure — accepted when
 *   the file fits the char cap (the zod schema's job) AND carries
 *   no active content (all-inputs A hardening).
 *
 * Dimensions are read from the image bytes (PNG IHDR, JPEG SOF,
 * WebP VP8 / VP8L / VP8X) with no dependency — the server has no
 * image library, and adding one for a header read would be the
 * tail wagging the dog. A raster image whose dimensions cannot be
 * read is refused as unreadable: the gates cannot be verified on
 * bytes we cannot parse, and a corrupt upload must never become a
 * stored logo.
 *
 * Errors are CODES (the LogoErrorCode set from organizer-logo.ts);
 * LOGO_SERVER_MESSAGES maps each code to the server message string
 * the schema returns. Those strings are the editor's own dict
 * sentences verbatim (profileLogoWrongType / TooSmall / TooWide /
 * Unreadable), so translateKnownMessage renders them in-language
 * on both sides — the server never invents user copy.
 */
import {
  LOGO_ALLOWED_TYPES,
  LOGO_MAX_ASPECT,
  LOGO_MIN_SHORT_SIDE_PX,
  type LogoErrorCode,
} from "@/lib/shared/organizer-logo";
import {
  sniffImageFormat,
  svgActiveContentProblem,
} from "@/lib/shared/image-format";

/** The server message for each gate refusal — the EN dict sentence, verbatim. */
export const LOGO_SERVER_MESSAGES: Record<LogoErrorCode, string> = {
  "wrong-type":
    "That file is not an image. Choose a PNG, JPG, WebP or SVG file.",
  // Source cap raised to 25 MB (all-inputs A); the dict sentence
  // still says 5 MB — mapped calmly in i18n-known-messages.ts.
  "too-big": "That file is over 25 MB. Choose a smaller one.",
  "too-small":
    "That logo is too small — at least 256 px on the short side, or it turns blurry.",
  "too-wide":
    "That logo is too wide or too tall to read as a mark — a square-ish image works best.",
  "too-large": "That logo is still too large after resizing. Choose a simpler image.",
  unreadable: "That image could not be read. Try another file.",
};

interface Dimensions {
  width: number;
  height: number;
}

/** PNG: the IHDR chunk carries width/height big-endian at bytes 16/20. */
function readPngDimensions(bytes: Buffer): Dimensions | null {
  if (bytes.length < 24) return null;
  if (
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47
  ) {
    return null;
  }
  if (bytes.toString("ascii", 12, 16) !== "IHDR") return null;
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (width === 0 || height === 0) return null;
  return { width, height };
}

/** JPEG: scan segments until a start-of-frame (SOF0/1/2) gives height then width. */
function readJpegDimensions(bytes: Buffer): Dimensions | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let off = 2;
  while (off + 3 < bytes.length) {
    if (bytes[off] !== 0xff) return null;
    const marker = bytes[off + 1];
    // Standalone markers carry no length — step over the two bytes.
    if (
      marker === 0xd8 ||
      marker === 0xd9 ||
      marker === 0x01 ||
      (marker >= 0xd0 && marker <= 0xd7)
    ) {
      off += 2;
      continue;
    }
    const len = bytes.readUInt16BE(off + 2);
    if (len < 2 || off + 2 + len > bytes.length) return null;
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      if (len < 7) return null;
      const height = bytes.readUInt16BE(off + 5);
      const width = bytes.readUInt16BE(off + 7);
      if (width === 0 || height === 0) return null;
      return { width, height };
    }
    off += 2 + len;
  }
  return null;
}

/** WebP: VP8X (canvas size), VP8L (packed 14-bit size) or VP8 lossy (14-bit size). */
function readWebpDimensions(bytes: Buffer): Dimensions | null {
  if (bytes.length < 30) return null;
  if (bytes.toString("ascii", 0, 4) !== "RIFF") return null;
  if (bytes.toString("ascii", 8, 12) !== "WEBP") return null;
  const chunk = bytes.toString("ascii", 12, 16);
  if (chunk === "VP8X") {
    const width = bytes.readUIntLE(24, 3) + 1;
    const height = bytes.readUIntLE(27, 3) + 1;
    return { width, height };
  }
  if (chunk === "VP8L") {
    if (bytes[20] !== 0x2f) return null;
    const bits = bytes.readUInt32LE(21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return { width, height };
  }
  if (chunk === "VP8 ") {
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) return null;
    const width = bytes.readUInt16LE(26) & 0x3fff;
    const height = bytes.readUInt16LE(28) & 0x3fff;
    if (width === 0 || height === 0) return null;
    return { width, height };
  }
  return null;
}

function readImageDimensions(mime: string, bytes: Buffer): Dimensions | null {
  if (mime === "image/png") return readPngDimensions(bytes);
  if (mime === "image/jpeg") return readJpegDimensions(bytes);
  if (mime === "image/webp") return readWebpDimensions(bytes);
  return null;
}

/**
 * Validate a logo data URL against the client gates. Returns the
 * refusal code, or null when the logo may be stored. The char cap
 * is NOT checked here — the zod schema owns it, so a too-long
 * data URL gets the cap message, not a dimension one.
 */
export function validateLogoDataUrl(dataUrl: string): LogoErrorCode | null {
  const match = /^data:(image\/[a-z+]+);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) return "unreadable";
  const mime = match[1];
  if (!(LOGO_ALLOWED_TYPES as readonly string[]).includes(mime)) {
    return "wrong-type";
  }
  let bytes: Buffer;
  try {
    bytes = Buffer.from(match[2], "base64");
  } catch {
    return "unreadable";
  }
  if (bytes.length === 0) return "unreadable";
  // SVG is vector: nothing to measure, no dimension to check —
  // but HARDENED (all-inputs A): the bytes must really be SVG and
  // carry no active content (script, handlers, javascript: links,
  // foreignObject, external references). The stored logo renders
  // on public invitations; it must stay inert on every surface.
  if (mime === "image/svg+xml") {
    if (sniffImageFormat(bytes)?.format !== "svg") return "unreadable";
    const text = bytes.toString("utf-8");
    return svgActiveContentProblem(text) ? "unreadable" : null;
  }
  const dims = readImageDimensions(mime, bytes);
  if (!dims) return "unreadable";
  const shortSide = Math.min(dims.width, dims.height);
  if (shortSide < LOGO_MIN_SHORT_SIDE_PX) return "too-small";
  if (Math.max(dims.width, dims.height) / shortSide > LOGO_MAX_ASPECT) {
    return "too-wide";
  }
  return null;
}
