/**
 * Event read + door PIN (feature boundaries row 5, slice 5F;
 * Group B remainder) — the last piece of the events hub
 * (events.ts, dissolved in 5F once creation extracted LAST):
 * getEvent and the door-PIN hash/match pair, verbatim, behind
 * the public index. publicEvent/PublicEvent/mapEvent already
 * live in shared/event-row.ts (D-5-6, slice 5B).
 *
 * Server-only: imports the database — client components must
 * never import the feature index that re-exports this (1d lesson).
 */
import crypto from "node:crypto";
import { getDb, row } from "@/lib/db";
import { mapEvent } from "@/lib/shared/event-row";
import { normalizePin } from "@/lib/shared/input-normalize";
import type { Event } from "@/lib/types";

export async function getEvent(id: string): Promise<Event | undefined> {
  const db = await getDb();
  const r = row<Record<string, unknown>>(
    await db.prepare(`SELECT * FROM events WHERE id = ?`).get(id),
  );
  if (!r) return undefined;
  return mapEvent(r);
}

/** Store a door PIN as `sha256:<hex>` — never plaintext (v2.5.1). */
export function hashDoorPin(pin: string): string {
  // Arabic-Indic digits hash as the same PIN the host set.
  const normalized = normalizePin(pin) ?? pin;
  return `sha256:${crypto.createHash("sha256").update(normalized, "utf8").digest("hex")}`;
}

/**
 * Does this PIN open the door? Accepts the hashed form, and — for
 * rows written before v2.5.1 — the legacy plaintext PIN, so a PIN set
 * before this deploy keeps working until the host next saves Settings
 * (which re-hashes it). The hashed comparison is constant-time.
 */
export function doorPinMatches(stored: string | null, pin: string | undefined): boolean {
  if (!stored || !pin) return false;
  if (stored.startsWith("sha256:")) {
    const a = Buffer.from(hashDoorPin(pin), "utf8");
    const b = Buffer.from(stored, "utf8");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  return (normalizePin(stored) ?? stored) === (normalizePin(pin) ?? pin);
}
