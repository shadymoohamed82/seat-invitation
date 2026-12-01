/**
 * Client-safe operation ids.
 *
 * The check-in outbox runs in the browser, so it cannot import the
 * server-only tokens module (node:crypto). Web Crypto's randomUUID is
 * available in every modern browser and in Node 19+, and a UUID is more
 * than enough entropy for an idempotency key.
 */
export function newOperationId(): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return globalThis.crypto.randomUUID();
  }
  // Fallback for very old contexts — still 122 bits of entropy.
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
