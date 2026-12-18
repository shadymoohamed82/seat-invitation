/**
 * Webhook contract — signing, verification, endpoint safety and
 * the delivery gate. CONTRACT ONLY: this module contains no
 * network code and cannot send anything. That is deliberate —
 * no automatic sending, ever, and a webhook must never become
 * the bypass around that law.
 *
 * How delivery exists (S5b, src/lib/webhooks/): a delivery is
 * an automation run through the existing approval path
 * (src/lib/automation), and `webhookDeliveryDecision` is the
 * last pure gate the sender re-validates at attempt time:
 * endpoint enabled explicitly, endpoint SSRF-checked, and a
 * HUMAN approval bound by sha256 to the exact body (pinned at
 * approval), fresh within 24h. An approval for one body
 * authorizes no other body, and there is no auto-fire
 * subscription.
 *
 * Signing follows the widely adopted timestamped-HMAC pattern
 * (study, never copy — the scheme is an industry convention):
 * header `t=<unix seconds>,v1=<hex hmac-sha256>` over
 * `<t>.<body>`, constant-time compare, 5-minute replay window,
 * secret rotation by verifying against any listed secret.
 *
 * Payloads carry ids and counts only — the automation catalog
 * law: PII-shaped keys are refused at build time so a name,
 * phone or entry code cannot ride out by accident.
 *
 * Endpoint validation refuses literal private/loopback targets
 * and non-https URLs. It cannot stop DNS rebinding (a public
 * name resolving private at send time): the sender
 * (webhook-sender.ts) resolves-and-pins at delivery, refuses
 * any private answer, and never follows redirects.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { classifyHttpStatus } from "./ops-jobs";

export const WEBHOOK_TOLERANCE_SECONDS = 300;
export const WEBHOOK_APPROVAL_TTL_MS = 24 * 60 * 60 * 1000;
const MIN_SECRET_LENGTH = 16;

function assertSecret(secret: string): void {
  if (typeof secret !== "string" || secret.length < MIN_SECRET_LENGTH) {
    throw new TypeError(
      `webhook secret must be at least ${MIN_SECRET_LENGTH} characters`);
  }
}

const FORBIDDEN_KEYS: ReadonlySet<string> = new Set([
  "phone", "email", "name", "guestname", "token", "secret",
  "password", "pin", "otp", "entrycode", "credential",
  "credentials", "apikey", "authorization", "address",
]);

function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
}

const TYPE_RE = /^[a-z][a-z0-9]*(\.[a-z][a-z0-9_]*)+$/;
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

/** Build the exact body bytes that get signed and (later) sent. */
export function buildWebhookBody(input: {
  id: string;
  type: string;
  createdAt: string;
  occasionId: string | null;
  data: Record<string, string | number | boolean>;
}): string {
  if (!ID_RE.test(input.id)) throw new TypeError("id must be an id");
  if (!TYPE_RE.test(input.type)) throw new TypeError("type must be a dotted slug");
  if (Number.isNaN(Date.parse(input.createdAt))) {
    throw new TypeError("createdAt must be an ISO timestamp");
  }
  if (input.occasionId !== null && !ID_RE.test(input.occasionId)) {
    throw new TypeError("occasionId must be an id or null");
  }
  for (const [key, value] of Object.entries(input.data)) {
    if (FORBIDDEN_KEYS.has(key.toLowerCase().replace(/[^a-z]/g, ""))) {
      throw new TypeError(`data.${key} may not leave in a webhook`);
    }
    if (!["string", "number", "boolean"].includes(typeof value)) {
      throw new TypeError(`data.${key} must be a scalar`);
    }
  }
  return canonical({
    id: input.id, type: input.type, createdAt: input.createdAt,
    occasionId: input.occasionId, data: input.data,
  });
}

/** sha256 of the exact body — what a human approval binds to. */
export function webhookBindingHash(body: string): string {
  return createHash("sha256").update(body).digest("hex");
}

export function signWebhook(input: {
  secret: string;
  timestampSeconds: number;
  body: string;
}): string {
  assertSecret(input.secret);
  if (!Number.isInteger(input.timestampSeconds) || input.timestampSeconds < 0) {
    throw new TypeError("timestampSeconds must be a non-negative integer");
  }
  const signature = createHmac("sha256", input.secret)
    .update(`${input.timestampSeconds}.${input.body}`).digest("hex");
  return `t=${input.timestampSeconds},v1=${signature}`;
}

export type WebhookVerifyResult =
  | { ok: true }
  | { ok: false; reason: "malformed_header" | "timestamp_outside_tolerance" | "signature_mismatch" };

/**
 * Verify an inbound (or echoed) delivery. `secret` may list
 * current + previous secrets during rotation. Every failure is
 * a named reason for logs; callers must answer one generic 401
 * so the reason never becomes an oracle.
 */
export function verifyWebhook(input: {
  secret: string | readonly string[];
  header: string;
  body: string;
  nowSeconds: number;
  toleranceSeconds?: number;
}): WebhookVerifyResult {
  const secrets = typeof input.secret === "string"
    ? [input.secret] : input.secret;
  secrets.forEach(assertSecret);
  const match = /^t=(\d{1,12}),v1=([0-9a-f]{64})$/.exec(input.header.trim());
  if (!match) return { ok: false, reason: "malformed_header" };
  const timestamp = Number(match[1]);
  const tolerance = input.toleranceSeconds ?? WEBHOOK_TOLERANCE_SECONDS;
  if (Math.abs(input.nowSeconds - timestamp) > tolerance) {
    return { ok: false, reason: "timestamp_outside_tolerance" };
  }
  const given = Buffer.from(match[2], "hex");
  for (const secret of secrets) {
    const expected = createHmac("sha256", secret)
      .update(`${timestamp}.${input.body}`).digest();
    if (given.length === expected.length && timingSafeEqual(given, expected)) {
      return { ok: true };
    }
  }
  return { ok: false, reason: "signature_mismatch" };
}

function isPrivateIpv4(host: string): boolean {
  const parts = host.split(".").map(Number);
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p))) return false;
  const [a, b] = parts;
  return a === 0 || a === 10 || a === 127
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168)
    || (a === 100 && b >= 64 && b <= 127)
    || a >= 224;
}

export type EndpointVerdict =
  | { ok: true; url: string }
  | { ok: false; reason: string };

/** SSRF-shaped endpoint refusal (literal targets; see header). */
export function validateWebhookEndpoint(raw: string): EndpointVerdict {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, reason: "not_a_url" };
  }
  if (url.protocol !== "https:") return { ok: false, reason: "https_required" };
  if (url.username || url.password) {
    return { ok: false, reason: "credentials_in_url" };
  }
  if (url.hash) return { ok: false, reason: "fragment_not_allowed" };
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost")
    || host.endsWith(".local") || host.endsWith(".internal")) {
    return { ok: false, reason: "private_host" };
  }
  if (isPrivateIpv4(host)) return { ok: false, reason: "private_host" };
  if (host.includes(":") && (host === "::1" || host.startsWith("fe80:")
    || host.startsWith("fc") || host.startsWith("fd"))) {
    return { ok: false, reason: "private_host" };
  }
  return { ok: true, url: url.toString() };
}

export interface WebhookApproval {
  approvedBy: string;
  approvedAtMs: number;
  bindingHash: string;
}

export interface WebhookDeliveryDecision {
  allowed: boolean;
  reason:
    | "approved" | "disabled" | "endpoint_refused"
    | "approval_required" | "approval_mismatch" | "approval_expired";
}

/**
 * The last gate before any future sender. All three must hold:
 * explicitly enabled, endpoint safe, human approval bound to
 * this exact body and still fresh. Anything else refuses.
 */
export function webhookDeliveryDecision(input: {
  enabled: boolean;
  endpointUrl: string;
  body: string;
  nowMs: number;
  approval?: WebhookApproval;
}): WebhookDeliveryDecision {
  if (!input.enabled) return { allowed: false, reason: "disabled" };
  if (!validateWebhookEndpoint(input.endpointUrl).ok) {
    return { allowed: false, reason: "endpoint_refused" };
  }
  const approval = input.approval;
  if (!approval?.approvedBy?.trim()) {
    return { allowed: false, reason: "approval_required" };
  }
  if (approval.bindingHash !== webhookBindingHash(input.body)) {
    return { allowed: false, reason: "approval_mismatch" };
  }
  if (input.nowMs - approval.approvedAtMs > WEBHOOK_APPROVAL_TTL_MS
    || approval.approvedAtMs > input.nowMs) {
    return { allowed: false, reason: "approval_expired" };
  }
  return { allowed: true, reason: "approved" };
}

/** Delivery outcome for the shared retry policy (ops-jobs). */
export function classifyDeliveryOutcome(
  status: number | null,
): "succeeded" | "retryable" | "permanent" {
  if (status === null) return "retryable"; // network failure/timeout
  if (status >= 200 && status < 300) return "succeeded";
  return classifyHttpStatus(status);
}
