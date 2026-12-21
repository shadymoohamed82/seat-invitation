/**
 * Tokens and entry codes.
 *
 * BEST PRACTICE: invitation tokens must be unguessable and revocable.
 * - 32 random bytes (256 bits) from crypto.randomBytes, base64url-encoded.
 *   Nobody can enumerate them; the token is the only credential a guest
 *   needs, and the host can revoke/regenerate it at any time.
 * - Entry codes are short, human-typable codes for the door (typed when a
 *   QR cannot be scanned). They use an unambiguous alphabet (no 0/O, 1/I)
 *   and are unique per guest, so a mistyped code fails closed.
 */
import crypto from "node:crypto";

export function newToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function newId(): string {
  return crypto.randomUUID();
}

export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function randomCodeChars(n: number): string {
  const bytes = crypto.randomBytes(n);
  let out = "";
  for (const b of bytes) out += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return out;
}

/** The non-secret entry-code prefix: the event's initials, for the
 * door staff. Derived credentials store it so renaming an event
 * never changes a code already in a guest's hand. */
export function entryCodePrefix(eventName: string): string {
  return eventName
    .split(/\s+/)
    .map((w) => w.replace(/[^A-Za-z]/g, "")[0] ?? "")
    .join("")
    .toUpperCase()
    .slice(0, 2)
    .padEnd(2, "X");
}

/** e.g. "ML-7K2Q-48" — prefix is the event's initials, for the door staff. */
export function newEntryCode(eventName: string): string {
  return `${entryCodePrefix(eventName)}-${randomCodeChars(4)}-${randomCodeChars(2)}`;
}

/** Client-generated operation id for idempotent check-in replay. */
export function newOperationId(): string {
  return crypto.randomUUID();
}
