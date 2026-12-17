/**
 * Entry-code shape — client-safe (v2.5, A7).
 *
 * This module has NO database imports on purpose: the door page
 * (CheckInPage, a client component) validates the shape BEFORE any
 * fetch, so an invalid code says "invalid code" immediately and
 * never enters the offline outbox. Importing it from src/features/checkin
 * pulled `pg` into the client bundle and broke the build
 * (webpack cannot resolve `tls`/`net` in the browser) — the same
 * class of bug as the v2.2 live pg-require failure. Server code
 * imports it from here too (src/features/checkin re-exports it).
 */
import { normalizeEntryCode } from "@/lib/shared/input-normalize";

export const ENTRY_CODE_RE = /^[A-Z]{2}-[A-Z0-9]{4}-[A-Z0-9]{2}$/;

/** Shape check the way a human types it: lower case, spaces,
 * missing dashes and Arabic-Indic digits are the same code. */
export function isEntryCodeFormat(code: string): boolean {
  return normalizeEntryCode(code) !== null;
}

/** The canonical code to send/queue, or null when it cannot be one. */
export function canonicalEntryCode(code: string): string | null {
  return normalizeEntryCode(code);
}
