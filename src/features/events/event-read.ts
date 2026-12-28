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
import { promisify } from "node:util";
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

/**
 * Door PIN at rest (recovery6 Lane B). A PIN is 4-8 digits: the
 * old unsalted fast `sha256:<hex>` form (and pre-v2.5.1 plaintext)
 * falls instantly to offline brute force if the DB leaks. New
 * PINs are salted scrypt `scrypt-pin$v1$<N>$<r>$<p>$<salt>$<hash>`.
 * N=4096 (~10ms async, never blocks the event loop) is the door
 * tradeoff: verified on every scan/poll, yet ~10^4x slower than
 * sha256 per guess with a per-event salt, so a leaked row costs
 * minutes-to-days per PIN instead of nothing. Legacy forms keep
 * opening the door (a live night never breaks) and upgrade in
 * place on first successful verify (upgradeDoorPinIfLegacy).
 */
const PIN_SCRYPT_N = 4096;
const PIN_SCRYPT_R = 8;
const PIN_SCRYPT_P = 1;
const PIN_KEYLEN = 32;
const scryptAsync = promisify(crypto.scrypt) as (
  password: string, salt: Buffer, keylen: number,
  options: crypto.ScryptOptions,
) => Promise<Buffer>;

const normalizedPin = (pin: string) => normalizePin(pin) ?? pin;

/** Legacy fast hash — kept only to verify/upgrade old rows. */
export function hashDoorPin(pin: string): string {
  return `sha256:${crypto.createHash("sha256").update(normalizedPin(pin), "utf8").digest("hex")}`;
}

/** Mint the current stored form for a newly set PIN. */
export async function hashDoorPinSecure(pin: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const hash = await scryptAsync(normalizedPin(pin), salt, PIN_KEYLEN,
    { N: PIN_SCRYPT_N, r: PIN_SCRYPT_R, p: PIN_SCRYPT_P });
  return `scrypt-pin$v1$${PIN_SCRYPT_N}$${PIN_SCRYPT_R}$${PIN_SCRYPT_P}$${salt.toString("hex")}$${hash.toString("hex")}`;
}

/** True when the stored form is legacy (sha256/plaintext). */
export function doorPinNeedsUpgrade(stored: string | null): boolean {
  return stored !== null && !stored.startsWith("scrypt-pin$v1$");
}

/**
 * Sync legacy verify (sha256/plaintext, constant-time). Never
 * accepts the scrypt form — door routes use verifyDoorPin.
 */
export function doorPinMatches(stored: string | null, pin: string | undefined): boolean {
  if (!stored || !pin || stored.startsWith("scrypt-pin$")) return false;
  const candidate = stored.startsWith("sha256:")
    ? hashDoorPin(pin)
    : `sha256:${crypto.createHash("sha256").update(normalizedPin(pin), "utf8").digest("hex")}`;
  const expected = stored.startsWith("sha256:")
    ? stored
    : `sha256:${crypto.createHash("sha256").update(normalizedPin(stored), "utf8").digest("hex")}`;
  const a = Buffer.from(candidate, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Verify any stored form. Malformed/tampered params refuse. */
export async function verifyDoorPin(
  stored: string | null, pin: string | undefined,
): Promise<boolean> {
  if (!stored || !pin) return false;
  if (!stored.startsWith("scrypt-pin$")) return doorPinMatches(stored, pin);
  const parts = stored.split("$");
  if (parts.length !== 7 || parts[1] !== "v1") return false;
  // Only the minted parameter shape is honoured: a tampered row
  // must neither weaken the compare nor DoS the door.
  if (Number(parts[2]) !== PIN_SCRYPT_N || Number(parts[3]) !== PIN_SCRYPT_R
      || Number(parts[4]) !== PIN_SCRYPT_P) return false;
  try {
    const salt = Buffer.from(parts[5], "hex");
    const expected = Buffer.from(parts[6], "hex");
    if (salt.length !== 16 || expected.length !== PIN_KEYLEN) return false;
    const hash = await scryptAsync(normalizedPin(pin), salt, PIN_KEYLEN,
      { N: PIN_SCRYPT_N, r: PIN_SCRYPT_R, p: PIN_SCRYPT_P });
    return crypto.timingSafeEqual(hash, expected);
  } catch { return false; }
}

/**
 * Upgrade-on-success: after a legacy PIN verifies, re-store it as
 * scrypt. CAS on the exact legacy value, so a concurrent PIN
 * change is never overwritten. Best-effort: failure returns false
 * and the door still opens — migration never breaks a live night.
 */
export async function upgradeDoorPinIfLegacy(
  eventId: string, stored: string | null, pin: string | undefined,
): Promise<boolean> {
  if (!stored || !pin || !doorPinNeedsUpgrade(stored)) return false;
  if (!doorPinMatches(stored, pin)) return false;
  try {
    const db = await getDb();
    const res = await db.prepare(
      "UPDATE events SET door_pin = ? WHERE id = ? AND door_pin = ?",
    ).run(await hashDoorPinSecure(pin), eventId, stored);
    return res.changes === 1;
  } catch { return false; }
}
