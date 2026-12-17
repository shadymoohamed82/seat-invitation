/**
 * Image format decisions — pure, node-testable (all-inputs slice A,
 * 2026-12-17). Shady: whatever format people upload, a big platform
 * handles it or refuses calmly by name — never silent breakage.
 *
 * The rule here: CONTENT wins. A file's name and declared MIME are
 * hints from whatever shared it (WhatsApp/Files often send no MIME,
 * uppercase extensions, .jfif, a PNG named .jpg); the magic bytes
 * are the truth. Everything decidable without a browser lives in
 * this file — sniffing, header dimensions for the decompression-
 * bomb guard, decode order, SVG sizing/safety — and the canvas
 * work in src/lib/shared/image-decode.ts + src/lib/photo.ts.
 *
 * Library accounting: `file-type` (MIT, checked 2026-12-17) is the
 * canonical magic-byte detector, but it is ESM-only, async, and
 * detects 100+ formats we must refuse anyway; the twelve image
 * signatures below are ~200 lines we own and test, with zero
 * bundle cost. `heic2any` (MIT) was declined again: ~340 KB gz of
 * WASM so Chrome can open HEIC, when Safari — where HEIC files
 * come from — decodes natively and Chrome now gets a calm refusal
 * naming the format instead of a generic failure.
 */

export type ImageFormat =
  | "jpeg" | "png" | "webp" | "gif" | "avif" | "bmp"
  | "tiff" | "svg" | "heic" | "heif" | "ico";

export interface SniffedImage {
  format: ImageFormat;
  mime: string;
  /** Known-animated (APNG acTL, animated WebP/AVIF, looping GIF).
   *  The pipeline keeps the FIRST frame on purpose — a photo slot
   *  is a still; animation is never stored. */
  animated: boolean;
}

export const FORMAT_MIME: Record<ImageFormat, string> = {
  jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
  gif: "image/gif", avif: "image/avif", bmp: "image/bmp",
  tiff: "image/tiff", svg: "image/svg+xml", heic: "image/heic",
  heif: "image/heif", ico: "image/x-icon",
};

/** Display name for calm refusals ("That HEIC photo …"). */
export const FORMAT_LABEL: Record<ImageFormat, string> = {
  jpeg: "JPEG", png: "PNG", webp: "WebP", gif: "GIF", avif: "AVIF",
  bmp: "BMP", tiff: "TIFF", svg: "SVG", heic: "HEIC", heif: "HEIF",
  ico: "ICO",
};

const EXTENSION_FORMAT: Record<string, ImageFormat> = {
  jpg: "jpeg", jpeg: "jpeg", jfif: "jpeg", pjpeg: "jpeg", jpe: "jpeg",
  png: "png", apng: "png", webp: "webp", gif: "gif", avif: "avif",
  bmp: "bmp", dib: "bmp", tif: "tiff", tiff: "tiff", svg: "svg",
  ico: "ico", heic: "heic", heics: "heic",
  heif: "heif", heifs: "heif", hif: "heif",
};

const MIME_FORMAT: Record<string, ImageFormat> = {
  "image/jpeg": "jpeg", "image/pjpeg": "jpeg", "image/jpg": "jpeg",
  "image/png": "png", "image/apng": "png", "image/webp": "webp",
  "image/gif": "gif", "image/avif": "avif", "image/bmp": "bmp",
  "image/x-ms-bmp": "bmp", "image/tiff": "tiff",
  "image/svg+xml": "svg", "image/heic": "heic",
  "image/heic-sequence": "heic", "image/heif": "heif",
  "image/heif-sequence": "heif", "image/x-icon": "ico",
  "image/vnd.microsoft.icon": "ico", "image/ico": "ico",
};

/** Camera/design formats no browser decodes. Refusing by name with
 *  the next step ("export as JPG") IS the correct handling; a WASM
 *  RAW/PSD decoder is megabytes for an edge case. */
const UNSUPPORTED_EXTENSIONS: Record<string, string> = {
  dng: "DNG", cr2: "CR2", cr3: "CR3", nef: "NEF", arw: "ARW",
  orf: "ORF", rw2: "RW2", raf: "RAF", pef: "PEF", srw: "SRW",
  psd: "PSD", xcf: "XCF", ai: "AI", eps: "EPS", jxl: "JPEG XL",
  jp2: "JPEG 2000", j2k: "JPEG 2000", qoi: "QOI", tga: "TGA",
};

function extensionOf(name: string): string {
  const match = /\.([a-z0-9]+)$/i.exec(name.trim());
  return match ? match[1].toLowerCase() : "";
}

export function extensionFormat(name: string): ImageFormat | null {
  return EXTENSION_FORMAT[extensionOf(name)] ?? null;
}

export function mimeFormat(type: string): ImageFormat | null {
  return MIME_FORMAT[type.trim().toLowerCase()] ?? null;
}

/** "DNG" / "PSD" … when the name says a format we must refuse. */
export function unsupportedFormatName(name: string): string | null {
  return UNSUPPORTED_EXTENSIONS[extensionOf(name)] ?? null;
}

const ascii = (b: Uint8Array, from: number, to: number): string =>
  String.fromCharCode(...b.subarray(from, to));
const u16le = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u16be = (b: Uint8Array, o: number) => (b[o] << 8) | b[o + 1];
const u32le = (b: Uint8Array, o: number) =>
  (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const u32be = (b: Uint8Array, o: number) =>
  ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const u24le = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16);

function containsAscii(b: Uint8Array, needle: string, limit: number): boolean {
  const end = Math.min(b.length, limit) - needle.length;
  outer: for (let i = 0; i <= end; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (b[i + j] !== needle.charCodeAt(j)) continue outer;
    }
    return true;
  }
  return false;
}

const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "heics"]);
const HEIF_BRANDS = new Set(["mif1", "mif2", "msf1", "heif", "heifs", "hif1"]);

/** SVG is text: BOM, whitespace, XML declaration, comments and a
 *  doctype may precede the root. An HTML page that merely CONTAINS
 *  an <svg> later is not an SVG file and must not sniff as one. */
function looksLikeSvg(b: Uint8Array): boolean {
  let text = new TextDecoder("utf-8", { fatal: false }).decode(b.subarray(0, 4096));
  text = text.replace(/^\uFEFF/, "").trimStart();
  for (;;) {
    if (text.startsWith("<?")) {
      const end = text.indexOf("?>");
      if (end < 0) return false;
      text = text.slice(end + 2).trimStart();
    } else if (text.startsWith("<!--")) {
      const end = text.indexOf("-->");
      if (end < 0) return false;
      text = text.slice(end + 3).trimStart();
    } else if (/^<!doctype/i.test(text)) {
      const end = text.indexOf(">");
      if (end < 0) return false;
      text = text.slice(end + 1).trimStart();
    } else break;
  }
  return /^<svg[\s>/]/i.test(text);
}

/** Magic-byte sniff. Null = not an image we can open (PDF, EXE,
 *  ZIP, empty, truncated header) — the caller refuses calmly. */
export function sniffImageFormat(b: Uint8Array): SniffedImage | null {
  const found = (format: ImageFormat, animated = false): SniffedImage =>
    ({ format, mime: FORMAT_MIME[format], animated });
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return found("jpeg");
  if (b.length >= 8 && b[0] === 0x89 && ascii(b, 1, 4) === "PNG" &&
      b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) {
    return found("png", containsAscii(b, "acTL", 65536));
  }
  if (b.length >= 6 && (ascii(b, 0, 6) === "GIF87a" || ascii(b, 0, 6) === "GIF89a")) {
    return found("gif", containsAscii(b, "NETSCAPE", 65536));
  }
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") {
    const animated = ascii(b, 12, 16) === "VP8X" && (b[20] & 0x02) !== 0;
    return found("webp", animated);
  }
  if (b.length >= 12 && ascii(b, 4, 8) === "ftyp") {
    const brand = ascii(b, 8, 12);
    if (brand === "avif") return found("avif");
    if (brand === "avis") return found("avif", true);
    if (HEIC_BRANDS.has(brand)) return found("heic", brand.endsWith("s"));
    if (HEIF_BRANDS.has(brand)) return found("heif", brand.endsWith("s"));
    return null; // mp4/mov and friends are not photos here
  }
  if (b.length >= 4 && ((ascii(b, 0, 2) === "II" && (u16le(b, 2) === 42 || u16le(b, 2) === 43)) ||
      (ascii(b, 0, 2) === "MM" && (u16be(b, 2) === 42 || u16be(b, 2) === 43)))) {
    return found("tiff");
  }
  // "BM" alone is two letters of text; the reserved field must be 0.
  if (b.length >= 14 && ascii(b, 0, 2) === "BM" && u32le(b, 6) === 0) return found("bmp");
  if (b.length >= 4 && b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return found("ico");
  if (looksLikeSvg(b)) return found("svg");
  return null;
}

export interface ImageDimensions { width: number; height: number }

function jpegDimensions(b: Uint8Array): ImageDimensions | null {
  let offset = 2;
  while (offset + 4 <= b.length) {
    if (b[offset] !== 0xff) return null;
    let marker = b[offset + 1];
    while (marker === 0xff && offset + 2 < b.length) { offset++; marker = b[offset + 1]; }
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 ||
        (marker >= 0xd0 && marker <= 0xd7)) { offset += 2; continue; }
    const length = u16be(b, offset + 2);
    if (length < 2) return null;
    const isSof = marker >= 0xc0 && marker <= 0xcf &&
      marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof && offset + 9 <= b.length) {
      return { width: u16be(b, offset + 7), height: u16be(b, offset + 5) };
    }
    if (marker === 0xda) return null; // scan data, no SOF seen
    offset += 2 + length;
  }
  return null;
}

function webpDimensions(b: Uint8Array): ImageDimensions | null {
  const chunk = ascii(b, 12, 16);
  if (chunk === "VP8X" && b.length >= 30) {
    return { width: u24le(b, 24) + 1, height: u24le(b, 27) + 1 };
  }
  if (chunk === "VP8L" && b.length >= 25 && b[20] === 0x2f) {
    const bits = u32le(b, 21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === "VP8 " && b.length >= 30 && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) {
    return { width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff };
  }
  return null;
}

function tiffDimensions(b: Uint8Array): ImageDimensions | null {
  const le = ascii(b, 0, 2) === "II";
  const u16 = le ? u16le : u16be;
  const u32 = le ? u32le : u32be;
  if (u16(b, 2) !== 42 || b.length < 8) return null; // BigTIFF: decoder decides
  const ifd = u32(b, 4);
  if (ifd + 2 > b.length) return null;
  const count = u16(b, ifd);
  let width = 0, height = 0;
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > b.length) return null;
    const tag = u16(b, entry), type = u16(b, entry + 2);
    const value = type === 3 ? u16(b, entry + 8) : type === 4 ? u32(b, entry + 8) : 0;
    if (tag === 256) width = value;
    if (tag === 257) height = value;
  }
  return width && height ? { width, height } : null;
}

function ispeDimensions(b: Uint8Array): ImageDimensions | null {
  let best: ImageDimensions | null = null;
  const limit = Math.min(b.length, 262144) - 16;
  for (let i = 4; i <= limit; i++) {
    if (ascii(b, i, i + 4) !== "ispe") continue;
    const width = u32be(b, i + 8), height = u32be(b, i + 12);
    if (width && height && (!best || width * height > best.width * best.height)) {
      best = { width, height };
    }
  }
  return best;
}

/** Header dimensions where they are cheap to read, so the bomb
 *  guard runs BEFORE a decoder allocates width×height×4 bytes.
 *  Null = unknown (truncated head, exotic variant): the decoder
 *  still runs, and its result is checked before any canvas. */
export function sniffImageDimensions(
  b: Uint8Array, format: ImageFormat,
): ImageDimensions | null {
  switch (format) {
    case "png":
      return b.length >= 24 && ascii(b, 12, 16) === "IHDR"
        ? { width: u32be(b, 16), height: u32be(b, 20) } : null;
    case "gif":
      return b.length >= 10 ? { width: u16le(b, 6), height: u16le(b, 8) } : null;
    case "bmp": {
      if (b.length < 26) return null;
      const dib = u32le(b, 14);
      if (dib >= 40) {
        const height = Math.abs(u32le(b, 22) | 0);
        return { width: u32le(b, 18), height };
      }
      return dib === 12 ? { width: u16le(b, 18), height: u16le(b, 20) } : null;
    }
    case "ico": {
      if (b.length < 6) return null;
      let best: ImageDimensions | null = null;
      const count = u16le(b, 4);
      for (let i = 0; i < count; i++) {
        const entry = 6 + i * 16;
        if (entry + 2 > b.length) break;
        const width = b[entry] === 0 ? 256 : b[entry];
        const height = b[entry + 1] === 0 ? 256 : b[entry + 1];
        if (!best || width * height > best.width * best.height) best = { width, height };
      }
      return best;
    }
    case "jpeg": return jpegDimensions(b);
    case "webp": return webpDimensions(b);
    case "tiff": return tiffDimensions(b);
    case "avif": case "heic": case "heif": return ispeDimensions(b);
    case "svg": return null; // vector: sized by svgIntrinsicSize
  }
}

/** Fit inside maxEdge, aspect kept, NEVER upscale, min 1px. */
export function fitWithinEdge(
  width: number, height: number, maxEdge: number,
): ImageDimensions {
  const longest = Math.max(width, height, 1);
  const scale = Math.min(1, maxEdge / longest);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Direct decode up to 64 MP (~256 MB RGBA worst case, transient).
 *  Real 200 MP phone photos scaled-decode instead of being
 *  refused; headers claiming more than 300 MP or a 65535px edge
 *  are decompression bombs and refused before any decoder runs. */
export const DIRECT_DECODE_MAX_PIXELS = 64_000_000;
export const REFUSE_MAX_PIXELS = 300_000_000;
export const REFUSE_MAX_EDGE = 65535;

export type DecodePlan =
  | { action: "direct" }
  | { action: "scaled"; width: number; height: number }
  | { action: "refuse" };

export function decodePlan(
  dims: ImageDimensions | null, targetEdge = 1600,
): DecodePlan {
  if (!dims) return { action: "direct" };
  const { width, height } = dims;
  if (width <= 0 || height <= 0 || width > REFUSE_MAX_EDGE ||
      height > REFUSE_MAX_EDGE || width * height > REFUSE_MAX_PIXELS) {
    return { action: "refuse" };
  }
  if (width * height > DIRECT_DECODE_MAX_PIXELS) {
    return { action: "scaled", ...fitWithinEdge(width, height, targetEdge) };
  }
  return { action: "direct" };
}

/** createImageBitmap first: deterministic first frame for animated
 *  GIF/APNG/WebP and EXIF orientation honoured (all 8 values,
 *  mirrored ones included — the decoder applies them, we never
 *  transform by hand or portrait shots would double-rotate).
 *  HTMLImageElement fallback for engines/formats the bitmap path
 *  rejects (SVG in Safari, TIFF/AVIF in some engines). SVG goes
 *  straight to <img>: an SVG loaded as an image cannot run script
 *  or fetch external resources, which is exactly the safe way to
 *  rasterize one — raw SVG is never stored as a photo. */
export function decodeOrder(format: ImageFormat): Array<"bitmap" | "img"> {
  return format === "svg" ? ["img"] : ["bitmap", "img"];
}

const SVG_ROOT = /<svg\b[^>]*>/i;

export function svgIntrinsicSize(text: string): ImageDimensions | null {
  const root = SVG_ROOT.exec(text)?.[0];
  if (!root) return null;
  const attr = (name: string): number | null => {
    const match = new RegExp(`\\b${name}\\s*=\\s*["']([0-9]*\\.?[0-9]+)(px)?["']`, "i").exec(root);
    return match ? parseFloat(match[1]) : null;
  };
  const width = attr("width"), height = attr("height");
  if (width && height) return { width, height };
  const viewBox = /\bviewBox\s*=\s*["']\s*[-0-9.]+\s+[-0-9.]+\s+([0-9.]+)\s+([0-9.]+)/i.exec(root);
  if (viewBox) {
    const w = parseFloat(viewBox[1]), h = parseFloat(viewBox[2]);
    if (w > 0 && h > 0) return { width: w, height: h };
  }
  if (width || height) {
    const side = width ?? height!;
    return { width: side, height: side };
  }
  return null;
}

/** Give the root an explicit raster size: an SVG with only a
 *  viewBox has no intrinsic pixels, and engines variously report
 *  0 or 300×150 — the artwork must rasterize at OUR chosen size. */
export function svgWithRasterSize(
  text: string, width: number, height: number,
): string | null {
  if (!SVG_ROOT.test(text)) return null;
  return text.replace(SVG_ROOT, (root) => {
    const stripped = root.replace(/\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*')/gi, "");
    return stripped.replace(/<svg\b/i, `<svg width="${width}" height="${height}"`);
  });
}

/** Stored-logo SVG gate (hardened, all-inputs A): a logo SVG is
 *  stored as a data URL and rendered on public invitations. In an
 *  <img> it is inert, but the stored bytes must never carry active
 *  content in case any surface ever inlines them — script, event
 *  handlers, javascript: links, foreignObject and external
 *  references are refused. Returns the reason, or null when clean.
 *  (Photo SVGs are rasterized through <img> instead, where active
 *  content cannot execute, so they need no refusal.) */
export function svgActiveContentProblem(text: string): string | null {
  if (/<script\b/i.test(text)) return "script element";
  if (/<foreignObject\b/i.test(text)) return "foreignObject element";
  if (/<(?:iframe|object|embed)\b/i.test(text)) return "embedded content";
  if (/\son(?:load|unload|click|dblclick|error|focus|blur|resize|scroll|keydown|keyup|keypress|mousedown|mouseup|mouseover|mouseout|mousemove|mouseenter|mouseleave|touchstart|touchend|pointerdown|pointerup|begin|end|repeat|animationstart|animationend)\s*=/i.test(text)) {
    return "event handler attribute";
  }
  if (/\b(?:href|src)\s*=\s*["']\s*javascript\s*:/i.test(text)) return "javascript: link";
  if (/\b(?:href|src)\s*=\s*["']\s*(?:https?:)?\/\//i.test(text)) return "external reference";
  return null;
}
