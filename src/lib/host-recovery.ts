/**
 * Host recovery + named deputy (v2.6, P0-1).
 *
 * The host secret is a capability link — lose the link and the event
 * is locked with no self-serve recovery (this already happened live,
 * twice, to Shady's own test events). Two bridges, both hashed at
 * rest like the host secret itself:
 *
 * 1. RECOVERY CODE — generated at creation, shown ONCE with the host
 *    link. A host who lost the link proves possession of the code and
 *    gets a FRESH host secret (the old link dies, exactly like a
 *    regenerate). A wrong code is refused with no hint about which
 *    half was wrong, and the attempt is rate-limited at the route.
 *    The code is 12 characters from an unambiguous alphabet
 *    (no 0/O, 1/I), in three groups of four: "K7Q2-9X4M-3P8D".
 * 2. DEPUTY — one named person with their own revocable secret. The
 *    deputy can run the dashboard (isHostRequest accepts the deputy
 *    secret); revoking the deputy clears only the deputy's hash, so
 *    the host link is untouched. The deputy cannot manage deputies,
 *    recover the event, or regenerate the host secret — those routes
 *    check the HOST secret only.
 *
 * Neither value is ever stored raw, and neither is ever serialised
 * to a client — the Event type does not carry them at all.
 */
import crypto from "node:crypto";
import { getDb, row, withTransaction } from "./db";
import { newToken } from "./tokens";
import { recordAudit } from "./audit";
import { normaliseAllDigits } from "@/lib/shared/input-normalize";

/**
 * SHA-256 of a secret, hex — the same hash host-auth.ts stores for
 * the host secret. Duplicated here (not imported) so host-auth can
 * import verifyDeputySecret from this file without a circular import.
 */
function hashSecret(secret: string): string {
  return crypto.createHash("sha256").update(secret, "utf8").digest("hex");
}

const RECOVERY_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function newRecoveryCode(): string {
  const bytes = crypto.randomBytes(12);
  const chars = Array.from(bytes, (b) => RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length]);
  return `${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}-${chars.slice(8, 12).join("")}`;
}

export function hashRecoveryCode(code: string): string {
  // Arabic-Indic digits typed for the code's digits are the same code.
  const normalised = normaliseAllDigits(code).replace(/[\s-]/g, "").toUpperCase();
  return crypto.createHash("sha256").update(normalised, "utf8").digest("hex");
}

/** Store a recovery code hash for an event (creation time). */
export async function setRecoveryCode(eventId: string, code: string): Promise<void> {
  await (await getDb()).prepare(`UPDATE events SET recovery_hash = ? WHERE id = ?`)
    .run(hashRecoveryCode(code), eventId);
}

/** Generate + store a recovery code; returns the raw code ONCE. */
export async function provisionRecoveryCode(eventId: string): Promise<string> {
  const code = newRecoveryCode();
  await setRecoveryCode(eventId, code);
  return code;
}

export async function verifyRecoveryCode(eventId: string, code: string | null | undefined): Promise<boolean> {
  if (!code || typeof code !== "string") return false;
  const stored = row<{ recovery_hash: string | null }>(
    await (await getDb()).prepare(`SELECT recovery_hash FROM events WHERE id = ?`).get(eventId),
  )?.recovery_hash;
  if (!stored) return false;
  const a = Buffer.from(hashRecoveryCode(code), "hex");
  const b = Buffer.from(stored, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Recover a lost host link: a valid recovery code provisions a FRESH
 * host secret (the old link dies). Returns the new raw secret ONCE,
 * or null when the code is wrong. The recovery code itself survives
 * — it can be used again if the new link is lost too.
 */
export async function recoverHostSecret(eventId: string, code: string): Promise<string | null> {
  if (!await verifyRecoveryCode(eventId, code)) return null;
  // CAS on the hash read once (close-round security A): a concurrent
  // regenerate/recover wins exactly once; the loser is rejected
  // instead of returning a secret already replaced.
  const db = await getDb();
  const stored = row<{ host_secret_hash: string | null }>(
    await db.prepare(`SELECT host_secret_hash FROM events WHERE id = ?`).get(eventId),
  )?.host_secret_hash ?? null;
  const secret = newToken();
  const result = stored === null
    ? await db.prepare(
        `UPDATE events SET host_secret_hash = ? WHERE id = ? AND host_secret_hash IS NULL`,
      ).run(hashSecret(secret), eventId)
    : await db.prepare(
        `UPDATE events SET host_secret_hash = ? WHERE id = ? AND host_secret_hash = ?`,
      ).run(hashSecret(secret), eventId, stored);
  if (result.changes !== 1) return null;
  // v2.7: a recovery use ends the old link — audited.
  await recordAudit(eventId, "host_recovered", "host");
  return secret;
}

/** Does this event have a recovery code set? (The create screen shows the code only when true.) */
export async function hasRecoveryCode(eventId: string): Promise<boolean> {
  const stored = row<{ recovery_hash: string | null }>(
    await (await getDb()).prepare(`SELECT recovery_hash FROM events WHERE id = ?`).get(eventId),
  )?.recovery_hash;
  return !!stored;
}

/* ------------------------------------------------------------------ */
/* Deputy                                                              */
/* ------------------------------------------------------------------ */

/**
 * Name a deputy: stores the name + the hash of a fresh deputy secret.
 * Returns the raw deputy secret ONCE — the host hands it to the deputy.
 * Naming a new deputy replaces the old one (one deputy at a time).
 */
export async function provisionDeputy(eventId: string, name: string): Promise<{ deputyName: string; deputySecret: string }> {
  const clean = name.trim();
  if (!clean) throw new Error("Name the deputy first.");
  if (clean.length > 120) throw new Error("The deputy's name is too long — at most 120 characters.");
  const secret = newToken();
  await withTransaction(async (tx) => {
    await tx.prepare(`UPDATE events SET deputy_name = ?, deputy_secret_hash = ? WHERE id = ?`).run(
      clean,
      hashSecret(secret),
      eventId,
    );
  });
  await recordAudit(eventId, "deputy_created", "host", `Deputy named: ${clean}`);
  return { deputyName: clean, deputySecret: secret };
}

/** Revoke the deputy: clears name + hash. The host link is untouched. */
export async function revokeDeputy(eventId: string): Promise<void> {
  await (await getDb()).prepare(`UPDATE events SET deputy_name = NULL, deputy_secret_hash = NULL WHERE id = ?`)
    .run(eventId);
  await recordAudit(eventId, "deputy_revoked", "host");
}

export async function getDeputy(eventId: string): Promise<{ name: string } | null> {
  const found = row<{ deputy_name: string | null }>(
    await (await getDb()).prepare(`SELECT deputy_name FROM events WHERE id = ?`).get(eventId),
  );
  return found?.deputy_name ? { name: found.deputy_name } : null;
}

export async function verifyDeputySecret(eventId: string, candidate: string | null | undefined): Promise<boolean> {
  if (!candidate || typeof candidate !== "string") return false;
  const stored = row<{ deputy_secret_hash: string | null }>(
    await (await getDb()).prepare(`SELECT deputy_secret_hash FROM events WHERE id = ?`).get(eventId),
  )?.deputy_secret_hash;
  if (!stored) return false;
  const candidateHash = hashSecret(candidate);
  const a = Buffer.from(candidateHash, "hex");
  const b = Buffer.from(stored, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
