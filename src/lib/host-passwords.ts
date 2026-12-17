/**
 * Password + reset-code crypto — extracted verbatim from
 * src/lib/host-accounts.ts (check11 slice A, god-file ratchet).
 * scrypt password hashing, SHA-256 token digests, and the no-email
 * reset code (see the host-accounts.ts header for the model).
 * host-accounts.ts re-exports the public symbols; the digest/reset
 * helpers are exported here only for its session/account code.
 * Passwords and hashes are never logged.
 */
import { normaliseAllDigits } from "@/lib/shared/input-normalize";
import crypto from "node:crypto";
import { promisify } from "node:util";

/**
 * Promisified scrypt. @types/node only types the 3-argument form
 * (password, salt, keylen), so the 4-argument form with options is
 * cast explicitly — the runtime accepts it (scrypt(password, salt,
 * keylen, options, callback) is the documented signature).
 */
const scryptAsync = promisify(crypto.scrypt) as (
  password: string | Buffer,
  salt: string | Buffer,
  keylen: number,
  options: crypto.ScryptOptions,
) => Promise<Buffer>;

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

/** Constant-time compare of two hex digests (false on length mismatch). */
export function hashesEqual(aHex: string, bHex: string): boolean {
  const a = Buffer.from(aHex, "hex");
  const b = Buffer.from(bHex, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/* ------------------------------------------------------------------ */
/* Passwords (scrypt)                                                  */
/* ------------------------------------------------------------------ */

export const SCRYPT_N = 16384;
export const SCRYPT_R = 8;
export const SCRYPT_P = 1;
export const SCRYPT_KEYLEN = 64;

/** `scrypt$v1$<N>$<r>$<p>$<salt hex>$<hash hex>` — the only stored form. */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const hash = (await scryptAsync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  })) as Buffer;
  return `scrypt$v1$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString("hex")}$${hash.toString("hex")}`;
}

/** False for a wrong password AND for a malformed stored hash. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 7 || parts[0] !== "scrypt" || parts[1] !== "v1") return false;
  const n = Number(parts[2]);
  const r = Number(parts[3]);
  const p = Number(parts[4]);
  // Hard-A: only the parameter shape hashPassword mints is honoured. A malformed/tampered stored row (tiny key, huge N) must neither
  // weaken the compare nor turn login into a CPU/memory DoS.
  if (n !== SCRYPT_N || r !== SCRYPT_R || p !== SCRYPT_P) return false;
  try {
    const salt = Buffer.from(parts[5], "hex");
    const expected = Buffer.from(parts[6], "hex");
    if (salt.length !== 16 || expected.length !== SCRYPT_KEYLEN) return false;
    const hash = (await scryptAsync(password, salt, expected.length, {
      N: n,
      r,
      p,
    })) as Buffer;
    if (hash.length !== expected.length) return false;
    return crypto.timingSafeEqual(hash, expected);
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Reset code (no-email bridge — see the file header)                  */
/* ------------------------------------------------------------------ */

const RESET_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function newResetCode(): string {
  const bytes = crypto.randomBytes(12);
  const chars = Array.from(bytes, (b) => RESET_ALPHABET[b % RESET_ALPHABET.length]);
  return `${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}-${chars.slice(8, 12).join("")}`;
}

export function hashResetCode(code: string): string {
  return sha256Hex(normaliseAllDigits(code).replace(/[\s-]/g, "").toUpperCase());
}

export function verifyResetCode(code: string, storedHash: string | null): boolean {
  if (!code || !storedHash) return false;
  return hashesEqual(hashResetCode(code), storedHash);
}
