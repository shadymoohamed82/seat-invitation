/**
 * Venue-photo storage (v2.3) — resolves the §7 precondition.
 *
 * The old route wrote uploads to `public/venues/` on the lambda
 * filesystem: ephemeral on Vercel, not shared between instances — a
 * photo uploaded today could 404 tomorrow. Photos are first-class
 * in v2.3 (banner on the guest map), so they need storage that
 * survives: the photo is stored IN THE DATABASE as a data URL on the
 * venue row (the same TEXT column, ~270 KB base64 for a ~200 KB
 * client-resized JPEG). It works identically on local SQLite and on
 * live Neon, needs no token, no new dependency, and no extra service
 * — and the photo travels with the venue row, so Duplicate carries
 * it for free.
 *
 * Vercel Blob, checked 2026-12-02 (the decision's first choice):
 * the Hobby free tier fits this product easily — 1 GB storage,
 * 10 GB data transfer/month, 10,000 simple + 2,000 advanced
 * operations/month (a photo is one advanced op per upload; a few
 * photos a month is a rounding error), files up to 5 TB, and no
 * billing on Hobby when a limit is hit (access blocks until the
 * 30-day window resets instead). But no Blob store and no
 * BLOB_READ_WRITE_TOKEN exist on this project yet — provisioning
 * one is dashboard work (create the store, set the token env var,
 * redeploy) — so the shipped mechanism is the plan's named fallback
 * (database), not a half-wired Blob branch that could never run.
 * If Shady wants Blob later, this is the one file that changes:
 * store the bytes with a Blob `put()` and return its public URL
 * instead of a data URL; every render site already handles both.
 *
 * Cost note: Neon free tier is 1 GB storage — ~3,700 photos at
 * 270 KB each. The demo holds a handful.
 */
export function photoDataUrl(bytes: Uint8Array, mime: string): string {
  return `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
}

/** True for a photo stored in the database (data URL). */
export function isDataPhoto(photo: string | null | undefined): boolean {
  return !!photo && photo.startsWith("data:image/");
}

/** True for a legacy file photo under /public/venues/. */
export function isLocalFilePhoto(photo: string | null | undefined): boolean {
  return !!photo && photo.startsWith("/venues/");
}

/**
 * Upload byte hygiene (ATLAS W2-05): the declared MIME type is
 * client-supplied and was trusted as-is, and the stored photo is
 * served publicly on guest invitations — so (a) sniff the magic
 * bytes and refuse anything that is not really the declared image
 * type, and (b) strip EXIF/metadata segments (a phone photo's GPS
 * must never ride a public asset). The normal client path already
 * re-encodes through canvas (EXIF gone); this is the server-side
 * defence for direct API uploads. Pure byte work, no dependency.
 * Returns the cleaned bytes, or null when the bytes do not match
 * the declared type.
 */
export function sanitizeVenuePhotoBytes(
  bytes: Uint8Array,
  mime: string,
): Uint8Array | null {
  if (mime === "image/jpeg") return stripJpegMetadata(bytes);
  if (mime === "image/png") return stripPngMetadata(bytes);
  if (mime === "image/webp") return stripWebpMetadata(bytes);
  return null;
}

function stripJpegMetadata(bytes: Uint8Array): Uint8Array | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const out: number[] = [0xff, 0xd8];
  let i = 2;
  while (i + 4 <= bytes.length) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1];
    // SOS: the scan data follows verbatim to EOI.
    if (marker === 0xda) {
      for (let j = i; j < bytes.length; j++) out.push(bytes[j]);
      return new Uint8Array(out);
    }
    // Standalone markers carry no length (TEM, RSTn, SOI, EOI).
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      out.push(bytes[i], marker);
      i += 2;
      continue;
    }
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    if (len < 2 || i + 2 + len > bytes.length) return null;
    // Drop APP1 (EXIF/XMP) and COM (comment) segments; keep the rest
    // (quantisation, Huffman, frame headers, JFIF APP0, ICC APP2).
    if (marker !== 0xe1 && marker !== 0xfe) {
      for (let j = i; j < i + 2 + len; j++) out.push(bytes[j]);
    }
    i += 2 + len;
  }
  return null;
}

function stripPngMetadata(bytes: Uint8Array): Uint8Array | null {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 8 || sig.some((b, i) => bytes[i] !== b)) return null;
  const drop = new Set(["eXIf", "tEXt", "zTXt", "iTXt", "tIME"]);
  const out: number[] = [...sig];
  let i = 8;
  let sawIhdr = false;
  while (i + 8 <= bytes.length) {
    const len =
      (bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3];
    const type = String.fromCharCode(bytes[i + 4], bytes[i + 5], bytes[i + 6], bytes[i + 7]);
    if (len < 0 || i + 12 + len > bytes.length) return null;
    if (type === "IHDR") sawIhdr = true;
    if (!drop.has(type)) {
      for (let j = i; j < i + 12 + len; j++) out.push(bytes[j]);
    }
    i += 12 + len;
    if (type === "IEND") return sawIhdr ? new Uint8Array(out) : null;
  }
  return null;
}

function stripWebpMetadata(bytes: Uint8Array): Uint8Array | null {
  const riff = String.fromCharCode(...bytes.slice(0, 4));
  const webp = String.fromCharCode(...bytes.slice(8, 12));
  if (bytes.length < 12 || riff !== "RIFF" || webp !== "WEBP") return null;
  const drop = new Set(["EXIF", "XMP "]);
  const chunks: number[] = [];
  let i = 12;
  while (i + 8 <= bytes.length) {
    const type = String.fromCharCode(bytes[i], bytes[i + 1], bytes[i + 2], bytes[i + 3]);
    const len =
      bytes[i + 4] | (bytes[i + 5] << 8) | (bytes[i + 6] << 16) | (bytes[i + 7] << 24);
    const padded = len + (len % 2);
    if (len < 0 || i + 8 + padded > bytes.length) return null;
    if (!drop.has(type)) {
      for (let j = i; j < i + 8 + padded; j++) chunks.push(bytes[j]);
    }
    i += 8 + padded;
  }
  if (chunks.length === 0) return null;
  const total = 4 + chunks.length;
  const out = new Uint8Array(8 + total);
  out.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  out[4] = total & 0xff;
  out[5] = (total >> 8) & 0xff;
  out[6] = (total >> 16) & 0xff;
  out[7] = (total >> 24) & 0xff;
  out.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  out.set(chunks, 12);
  return out;
}
