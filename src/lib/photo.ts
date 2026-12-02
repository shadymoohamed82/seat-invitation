/**
 * Organizer-provided venue photo — client-side optimisation.
 *
 * BEST PRACTICE (performance budget): a photo is optimised BEFORE it
 * ever reaches the server, so the upload itself is small and the stored
 * file never hurts page weight. The image is resized on the device to at
 * most 1200px on its longest side and re-encoded as JPEG (quality 0.82)
 * — a phone photo of several MB becomes ~150–250 KB. The server still
 * enforces its own type/size limits (defence in depth) and serves the
 * file through next/image (AVIF/WebP, lazy).
 *
 * This module is client-safe (no node imports) so components can use it.
 */

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // before resize
export const MAX_PHOTO_DIMENSION = 1200;
export const ALLOWED_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Returns an error message (English, plain) or null when the file is fine. */
export function validatePhotoFile(file: File): string | null {
  if (!ALLOWED_PHOTO_TYPES.includes(file.type)) {
    return "That file is not a photo. Please choose a JPG, PNG or WebP image.";
  }
  if (file.size > MAX_PHOTO_BYTES) {
    return "That photo is over 5 MB. Please choose a smaller one.";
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

/** Resize + re-encode to a web-friendly JPEG. Returns a new File. */
export async function resizePhotoFile(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(
    1,
    MAX_PHOTO_DIMENSION / Math.max(bitmap.width, bitmap.height),
  );
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not process this photo.");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.82),
  );
  if (!blob) throw new Error("Could not process this photo.");
  return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", {
    type: "image/jpeg",
  });
}
