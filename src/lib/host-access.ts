/**
 * Host-secret exchange — get the secret OUT of the URL.
 *
 * Old management links (`/events/<id>?host=<secret>`) keep working: the
 * client exchanges the secret ONCE at
 * `POST /api/events/[id]/host-exchange`, scrubs `?host=` from the
 * address bar (history.replaceState, src/lib/host-client.ts), and
 * from then on an HttpOnly cookie carries host access — the secret
 * itself never rides in a URL, history entry, screenshot or log
 * again, and API calls carry no `?host=` either.
 *
 * The cookie is a signed, expiring token, NOT the secret:
 *   v1.<eventId>.<role>.<expiresAtMs>.<nonce>.<csrf>.<mac>
 * mac = HMAC-SHA256(key = the event's CURRENT stored secret hash
 * for that role, message = everything before the mac). Binding the
 * MAC to the stored hash gives revocation for free: regenerating
 * the host secret (or removing/regenerating the deputy) changes
 * the hash, so every outstanding cookie for that role dies at
 * once — exactly like the old link. No new table, no migration.
 * The raw secret is never stored in or recoverable from the cookie.
 *
 * CSRF: cookie auth is ambient, so mutations must double-submit —
 * the csrf value inside the signed payload is mirrored in a
 * readable `si_host_csrf` cookie and must arrive again in the
 * `x-csrf-token` header (checked in auth-middleware). A cross-site
 * form can send the cookie but cannot read it or set the header.
 *
 * Expiry/renew/revoke: 7-day expiry; POST host-exchange with a
 * still-valid cookie (no secret) renews it; DELETE host-exchange
 * clears both cookies (sign this browser out); secret regeneration
 * revokes all cookies server-side as described above.
 */
import crypto from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { getDb, row } from "./db";
import { getHostSecretHash, verifyHostSecret } from "./host-auth";
import { verifyDeputySecret } from "./host-recovery";
import { newToken } from "./tokens";

export const HOST_ACCESS_COOKIE = "si_host_access";
export const HOST_CSRF_COOKIE = "si_host_csrf";
export const HOST_ACCESS_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export type HostAccessRole = "host" | "deputy";
export interface HostAccess {
  eventId: string;
  role: HostAccessRole;
  expiresAt: number;
  csrf: string;
}

async function roleHash(eventId: string, role: HostAccessRole): Promise<string | null> {
  if (role === "host") return getHostSecretHash(eventId);
  const found = row<{ deputy_secret_hash: string | null }>(
    await (await getDb())
      .prepare(`SELECT deputy_secret_hash FROM events WHERE id = ?`)
      .get(eventId),
  );
  return found?.deputy_secret_hash ?? null;
}

function mac(keyHash: string, payload: string): string {
  return crypto.createHmac("sha256", keyHash).update(payload, "utf8").digest("base64url");
}

function equal(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

/** Mint a cookie token for a role whose secret was just verified. */
export async function mintHostAccess(
  eventId: string,
  role: HostAccessRole,
): Promise<{ token: string; csrf: string; expiresAt: number } | null> {
  const key = await roleHash(eventId, role);
  if (!key) return null;
  const csrf = newToken();
  const expiresAt = Date.now() + HOST_ACCESS_TTL_MS;
  const payload = ["v1", eventId, role, String(expiresAt), newToken(), csrf].join(".");
  return { token: `${payload}.${mac(key, payload)}`, csrf, expiresAt };
}

/**
 * Exchange a raw secret (host or deputy) for a cookie token.
 * Null when the secret matches neither — same answer either way.
 */
export async function exchangeHostSecret(eventId: string, secret: string | null | undefined) {
  if (!secret || typeof secret !== "string") return null;
  if (await verifyHostSecret(eventId, secret)) {
    const minted = await mintHostAccess(eventId, "host");
    return minted ? { ...minted, role: "host" as const } : null;
  }
  if (await verifyDeputySecret(eventId, secret)) {
    const minted = await mintHostAccess(eventId, "deputy");
    return minted ? { ...minted, role: "deputy" as const } : null;
  }
  return null;
}

/** Verify a cookie token for THIS event. Null = no access. */
export async function verifyHostAccess(
  eventId: string,
  token: string | null | undefined,
): Promise<HostAccess | null> {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 7 || parts[0] !== "v1") return null;
  const [, tokenEvent, role, expiresRaw, , csrf, presentedMac] = parts;
  if (tokenEvent !== eventId) return null; // cookie is per-event, never portable
  if (role !== "host" && role !== "deputy") return null;
  const expiresAt = Number(expiresRaw);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return null;
  const key = await roleHash(eventId, role);
  if (!key) return null; // secret removed/regenerated away = revoked
  const payload = parts.slice(0, 6).join(".");
  if (!equal(mac(key, payload), presentedMac)) return null;
  return { eventId, role, expiresAt, csrf };
}

/** The verified host-access cookie on a request, if any. */
export async function hostAccessFromRequest(
  req: NextRequest,
  eventId: string,
): Promise<HostAccess | null> {
  return verifyHostAccess(eventId, req.cookies.get(HOST_ACCESS_COOKIE)?.value);
}

/** CSRF double-submit for cookie-auth mutations. */
export function hostAccessCsrfOk(req: NextRequest, access: HostAccess): boolean {
  const cookieValue = req.cookies.get(HOST_CSRF_COOKIE)?.value ?? null;
  const headerValue = req.headers.get("x-csrf-token");
  if (!cookieValue || !headerValue) return false;
  return equal(cookieValue, headerValue) && equal(headerValue, access.csrf);
}

function cookieBase(req: NextRequest) {
  return {
    path: "/",
    sameSite: "lax" as const,
    // Secure on any https origin and always in production; plain
    // http localhost dev keeps working (existing session pattern).
    secure: process.env.NODE_ENV === "production" || req.nextUrl.protocol === "https:",
    maxAge: HOST_ACCESS_TTL_MS / 1000,
  };
}

/** Set both cookies (access HttpOnly, csrf readable double-submit). */
export function setHostAccessCookies(
  req: NextRequest,
  res: NextResponse,
  minted: { token: string; csrf: string },
): void {
  res.cookies.set(HOST_ACCESS_COOKIE, minted.token, { ...cookieBase(req), httpOnly: true });
  res.cookies.set(HOST_CSRF_COOKIE, minted.csrf, { ...cookieBase(req), httpOnly: false });
}

/** Clear both cookies (DELETE host-exchange = sign this browser out). */
export function clearHostAccessCookies(req: NextRequest, res: NextResponse): void {
  res.cookies.set(HOST_ACCESS_COOKIE, "", { ...cookieBase(req), httpOnly: true, maxAge: 0 });
  res.cookies.set(HOST_CSRF_COOKIE, "", { ...cookieBase(req), httpOnly: false, maxAge: 0 });
}
