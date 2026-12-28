/**
 * Per-endpoint signing secret — derived, never stored (S5b).
 *
 * secret = "whsec_" + base64url(HMAC-SHA256(masterKey,
 * "seat-webhook:v1:<endpointId>:<version>")). Nothing secret at
 * rest: the database holds only the version counter, rotation
 * bumps it, and verification accepts current + previous during
 * the grace window so a receiver can roll over without downtime.
 * The secret is shown to the organizer exactly once, at creation
 * and at rotation; it is never logged, audited or listed again.
 *
 * The master key is a dedicated operator-set environment secret
 * (WEBHOOK_MASTER_KEY, at least 32 characters) — never
 * CRON_SECRET, whose job is scheduling, not signing. Absent or
 * short, the feature fails closed: endpoints cannot be created
 * and deliveries refuse, with an honest line in the UI.
 */
import { createHmac } from "node:crypto";

export const WEBHOOK_MASTER_KEY_ENV = "WEBHOOK_MASTER_KEY";
const MIN_MASTER_KEY_LENGTH = 32;

/** The master key, or null when unset/too short (fail closed). */
export function webhookMasterKey(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const value = env[WEBHOOK_MASTER_KEY_ENV];
  // A whitespace-only value is not a key: it must fail closed like
  // an unset one, or `configured` lies and deliveries sign with a
  // blank key (REC-6 Lane D). A real key is returned verbatim —
  // trimming it would silently change every derived secret.
  if (!value || !value.trim() || value.length < MIN_MASTER_KEY_LENGTH) return null;
  return value;
}

export function deriveWebhookSecret(
  masterKey: string, endpointId: string, version: number,
): string {
  const mac = createHmac("sha256", masterKey)
    .update(`seat-webhook:v1:${endpointId}:${version}`)
    .digest("base64url");
  return `whsec_${mac}`;
}

/** Current + previous secret for rotation-grace verification. */
export function webhookSecretCandidates(
  masterKey: string, endpointId: string, version: number,
): string[] {
  const current = deriveWebhookSecret(masterKey, endpointId, version);
  if (version <= 1) return [current];
  return [current, deriveWebhookSecret(masterKey, endpointId, version - 1)];
}
